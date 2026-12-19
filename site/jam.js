// SUBMOTIF landing page: the techno sketch (ADR-084). A small groovebox in Web Audio: every sound is synthesised live
// (no samples, no network), scheduled ahead on the audio clock. Simple view: vibe, XY "light" pad, part toggles, Drop.
// Step-grid view: the same pattern as six lanes of 16 steps. It is a browser sketch, not SUBMOTIF's audio engine.
// CSP: no inline styles; positions go through CSSOM custom properties.
(() => {
  const box = document.getElementById("jam-box");
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!box || !AC) return;
  const pl = document.documentElement.lang === "pl";
  const W = pl ? { play: "Odtwórz", stop: "Zatrzymaj", building: "Narasta…", dropping: "DROP!", mutate: "Zmutuj", clear: "Wyczyść", swing: "Swing",
                   hint: "Kliknij krok, żeby dodać uderzenie. Shift+klik: akcent.", step: "krok", shape: ["Wybrzmienie", "Głębia", "Otwarcie", "Pogłos", "Filtr", "Echo"] }
               : { play: "Play", stop: "Stop", building: "Building…", dropping: "DROP!", mutate: "Mutate", clear: "Clear", swing: "Swing",
                   hint: "Click a step to add a hit. Shift-click to accent it.", step: "step", shape: ["Decay", "Depth", "Open", "Reverb", "Cutoff", "Echo"] };
  const $ = (s, r = box) => r.querySelector(s);
  const $$ = (s, r = box) => Array.from(r.querySelectorAll(s));
  box.hidden = false;
  document.querySelector("#jam .jam-nojs")?.setAttribute("hidden", "");

  // ------------------------------------------------------------------ pattern and presets
  const LANES = ["kick", "rumble", "hats", "clap", "acid", "stab"];
  const ROOTS = { A: 55, B: 61.74, C: 65.41, D: 73.42, E: 41.2, F: 43.65, G: 49 }; // the bass note of each minor key, around A1
  let ROOT = ROOTS.A;
  const P = (s) => s.split("").map((c) => (c === "x" ? 1 : c === "X" ? 2 : 0));
  const ACID_NOTES = [12, 0, 15, 12, 0, 19, 0, 22, 12, 0, 12, 15, 0, 17, 19, 0]; // semitones above A1
  const VIBES = {
    warehouse: { bpm: 130, x: 0.32, y: 0.68, on: ["kick", "rumble", "hats", "clap"],
      p: { kick: "X...x...X...x...", rumble: "..x...x...x...x.", hats: "..X...X...X...X.", clap: "....x.......x...", acid: "x.Xx.x.Xx.xX.xx.", stab: "......x.......x." } },
    hypnotic: { bpm: 128, x: 0.48, y: 0.5, on: ["kick", "rumble", "hats", "stab"],
      p: { kick: "X...x...X...x...", rumble: ".x.x.x.x.x.x.x.x", hats: "..x...X...x...X.", clap: "....x.......x...", acid: "x.x..X.x..x..X..", stab: "..x.....x....x.." } },
    acid: { bpm: 132, x: 0.6, y: 0.72, on: ["kick", "rumble", "hats", "clap", "acid"],
      p: { kick: "X...x...X...x...", rumble: "..x...x...x...x.", hats: "x.X.x.X.x.X.x.X.", clap: "....x.......x...", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....." } },
    peak: { bpm: 135, x: 0.8, y: 0.88, on: ["kick", "rumble", "hats", "clap", "stab"],
      p: { kick: "X...x...X...x...", rumble: ".xx..xx..xx..xx.", hats: "x.X.x.X.x.X.xxX.", clap: "....X.......X..x", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....x" } },
  };
  const S = {
    vibe: "hypnotic", bpm: 128, x: 0.5, y: 0.45, swing: 0.54, vol: 0.75, res: 0.2, rev: 0.4, dly: 0.4,
    pv: { kick: 0.8, rumble: 0.8, hats: 0.8, clap: 0.8, acid: 0.8, stab: 0.8 },
    on: new Set(), pat: {}, shape: { kick: 0.4, rumble: 0.6, hats: 0.45, clap: 0.35, acid: 0.6, stab: 0.5 },
    playing: false, phase: "loop", phaseStep: 0, step: 0,
  };

  // ------------------------------------------------------------------ audio graph (built on first Play)
  let ctx = null, G = null, noiseBuf = null;
  function build() {
    ctx = new AC();
    // master: soft saturation into a fast compressor acting as a limiter
    const sat = ctx.createWaveShaper(); sat.curve = tanhCurve(1.6); sat.oversample = "2x";
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -10; out.knee.value = 6; out.ratio.value = 8; out.attack.value = 0.002; out.release.value = 0.12;
    const master = ctx.createGain(); master.gain.value = 0.58;
    const an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.78;
    sat.connect(out).connect(master).connect(an).connect(ctx.destination);
    // music bus: ducked by the kick (sidechain), then the build high-pass and the dark/bright low-pass
    const duck = ctx.createGain();
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 20; hp.Q.value = 0.8;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 0.9;
    const bus = ctx.createGain(); bus.connect(duck).connect(hp).connect(lp).connect(sat);
    const kbus = ctx.createGain(); kbus.gain.value = 0.95; kbus.connect(sat); // the kick skips the filter so it stays punchy
    // rumble: the kick sent into a long dark reverb, low-passed hard and ducked, the classic warehouse low end
    const rumRev = ctx.createConvolver(); rumRev.buffer = impulse(3.2, 1.6);
    const rumLp = ctx.createBiquadFilter(); rumLp.type = "lowpass"; rumLp.frequency.value = 150; rumLp.Q.value = 1.4;
    const rumHp = ctx.createBiquadFilter(); rumHp.type = "highpass"; rumHp.frequency.value = 32;
    const rumDuck = ctx.createGain(); const rumIn = ctx.createGain(); rumIn.gain.value = 0;
    const rumSat = ctx.createWaveShaper(); rumSat.curve = tanhCurve(3);
    rumIn.connect(rumRev).connect(rumLp).connect(rumHp).connect(rumSat).connect(rumDuck).connect(hp);
    // room reverb and a dub delay for stabs and the acid line
    const rev = ctx.createConvolver(); rev.buffer = impulse(2.4, 2.6);
    const revHp = ctx.createBiquadFilter(); revHp.type = "highpass"; revHp.frequency.value = 350;
    const revIn = ctx.createGain(); revIn.gain.value = 0.25; revIn.connect(revHp).connect(rev).connect(duck);
    const dly = ctx.createDelay(1.5); const fb = ctx.createGain(); fb.gain.value = 0.45;
    const dlf = ctx.createBiquadFilter(); dlf.type = "bandpass"; dlf.frequency.value = 1300; dlf.Q.value = 0.8;
    const dIn = ctx.createGain(); dIn.gain.value = 0.5;
    dIn.connect(dly).connect(dlf).connect(fb).connect(dly); dlf.connect(duck);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // one channel per part, so the mixer faders are real gain stages
    const pg = {};
    for (const l of LANES) { pg[l] = ctx.createGain(); pg[l].gain.value = partGain(l); pg[l].connect(l === "kick" ? kbus : bus); }
    G = { out: sat, master, an, hp, lp, bus, kbus, duck, rumIn, rumDuck, revIn, dly, dIn, pg };
    applyFx(true);
    applyXY(true);
  }
  const partGain = (l) => (S.pv[l] / 0.8) ** 2; // 80% on the fader is unity gain
  function applyFx(now) {
    if (!G) return;
    const t = ctx.currentTime, set = (prm, v) => (now ? (prm.value = v) : prm.setTargetAtTime(v, t, 0.05));
    set(G.master.gain, 0.78 * S.vol);
    if (S.phase !== "drop") set(G.lp.Q, 0.7 + S.res * 13);
    set(G.dIn.gain, S.dly * 1.25);
    for (const l of LANES) set(G.pg[l].gain, partGain(l));
    G.revIn.gain.setTargetAtTime((0.12 + (1 - S.y) * 0.3) * S.rev * 2.5, t, 0.1);
  }
  function tanhCurve(k) { const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } return c; }
  function impulse(sec, decay) {
    const len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay; }
    return b;
  }
  const noise = () => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s; };
  const env = (g, t, peak, a, dec) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); };
  const pump = (node, t, depth, len) => { node.gain.cancelScheduledValues(t); node.gain.setValueAtTime(1 - depth, t); node.gain.setTargetAtTime(1, t + 0.02, len); };

  // ------------------------------------------------------------------ voices
  let kickCurve = null, kickDrive = -1;
  function kick(t, acc) {
    const drive = 1.8 + S.y * 3.5;
    if (drive !== kickDrive) { kickCurve = tanhCurve(drive); kickDrive = drive; }
    const o = ctx.createOscillator(), g = ctx.createGain(), sh = ctx.createWaveShaper(); sh.curve = kickCurve;
    o.frequency.setValueAtTime(230, t); o.frequency.exponentialRampToValueAtTime(58, t + 0.035); o.frequency.exponentialRampToValueAtTime(44, t + 0.32);
    const dec = 0.32 + S.shape.kick * 0.45;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(acc ? 1 : 0.88, t + 0.0015);
    g.gain.setValueAtTime(acc ? 1 : 0.88, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    o.connect(sh).connect(g).connect(G.pg.kick); o.start(t); o.stop(t + dec + 0.05);
    // the click: a short, bright tick that cuts through on small speakers
    const c = ctx.createOscillator(), cg = ctx.createGain(); c.type = "triangle"; c.frequency.setValueAtTime(3200, t); c.frequency.exponentialRampToValueAtTime(900, t + 0.01);
    env(cg, t, 0.22, 0.0008, 0.012); c.connect(cg).connect(G.pg.kick); c.start(t); c.stop(t + 0.03);
    // everything else breathes around the kick
    pump(G.duck, t, 0.55 * (0.6 + S.y * 0.4), 0.07);
    pump(G.rumDuck, t, 0.92, 0.09);
    // feed the rumble reverb
    if (S.on.has("rumble")) { const s = ctx.createGain(); s.gain.value = 0.9; g.connect(s).connect(G.rumIn); }
  }
  function rumble(t, acc) { // rolling off-beat sub pulses under the reverb rumble
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = "sawtooth"; o.frequency.value = ROOT; f.type = "lowpass"; f.frequency.value = 110 + S.shape.rumble * 200; f.Q.value = 3;
    env(g, t, (acc ? 0.42 : 0.3) * (0.6 + S.y * 0.5), 0.005, 0.09 + S.shape.rumble * 0.1);
    o.connect(f).connect(g).connect(G.pg.rumble); o.start(t); o.stop(t + 0.4);
  }
  const HAT_F = [205.3, 304.4, 369.6, 522.7, 540, 800]; // the classic metallic cluster: six detuned squares
  function hat(t, acc, open, lvl = 1) {
    const sum = ctx.createGain(); sum.gain.value = 0.16;
    for (const fr of HAT_F) { const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = fr * 1.7; o.connect(sum); o.start(t); o.stop(t + 0.6); }
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 10000; bp.Q.value = 0.9;
    const hp2 = ctx.createBiquadFilter(); hp2.type = "highpass"; hp2.frequency.value = 7000;
    const g = ctx.createGain(); const dec = open ? 0.16 + S.shape.hats * 0.35 : 0.035 + S.shape.hats * 0.04;
    env(g, t, (acc ? 0.55 : 0.36) * lvl, 0.0008, dec);
    sum.connect(bp).connect(hp2).connect(g).connect(G.pg.hats);
    const n = noise(), nf = ctx.createBiquadFilter(), ng = ctx.createGain(); nf.type = "highpass"; nf.frequency.value = 9000;
    env(ng, t, 0.08 * lvl, 0.0008, dec * 0.8); n.connect(nf).connect(ng).connect(G.pg.hats); n.start(t); n.stop(t + dec + 0.05);
  }
  function clap(t, acc, lvl = 1) {
    const n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "bandpass"; f.frequency.value = 1250; f.Q.value = 1.1;
    const p = 0.6 * lvl * (acc ? 1.15 : 1);
    g.gain.setValueAtTime(0.0001, t);
    for (let k = 0; k < 4; k++) { const tk = t + k * 0.009; g.gain.exponentialRampToValueAtTime(p, tk + 0.0008); g.gain.exponentialRampToValueAtTime(p * 0.12, tk + 0.008); }
    g.gain.exponentialRampToValueAtTime(p * 0.5, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16 + S.shape.clap * 0.18);
    n.connect(f).connect(g).connect(G.pg.clap); const send = ctx.createGain(); send.gain.value = (0.45 + S.shape.clap * 0.8) * partGain("clap"); g.connect(send).connect(G.revIn);
    n.start(t); n.stop(t + 0.5);
  }
  let acidLast = null, acidCurve = null;
  function acid(t, acc, step, slide) {
    acidCurve = acidCurve || tanhCurve(4);
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), sh = ctx.createWaveShaper(), g = ctx.createGain();
    o.type = "sawtooth"; const fr = ROOT * 2 ** (ACID_NOTES[step] / 12);
    if (slide && acidLast) { o.frequency.setValueAtTime(acidLast, t); o.frequency.exponentialRampToValueAtTime(fr, t + 0.07); } else o.frequency.setValueAtTime(fr, t);
    acidLast = fr;
    const base = 160 + S.shape.acid * 420 + S.x * 420, peak = base + (acc ? 3600 : 1800) * (0.5 + S.y * 0.6);
    f.type = "lowpass"; f.Q.value = 16 + S.shape.acid * 8; f2.type = "lowpass"; f2.Q.value = 4;
    for (const ff of [f, f2]) { ff.frequency.setValueAtTime(peak, t); ff.frequency.exponentialRampToValueAtTime(base, t + (acc ? 0.24 : 0.15)); }
    sh.curve = acidCurve;
    const st = stepDur(), lv = acc ? 0.2 : 0.14;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(lv, t + 0.003); g.gain.setValueAtTime(lv, t + st * (slide ? 0.98 : 0.75)); g.gain.exponentialRampToValueAtTime(0.0001, t + st * (slide ? 1.05 : 0.95));
    o.connect(f).connect(f2).connect(sh).connect(g).connect(G.pg.acid); const send = ctx.createGain(); send.gain.value = 0.3 * partGain("acid"); g.connect(send).connect(G.dIn);
    o.start(t); o.stop(t + st * 1.2 + 0.05);
  }
  function stab(t, acc) {
    const chord = [12, 15, 19, 22]; // A minor 7: the dub-techno chord
    const f = ctx.createBiquadFilter(), hp2 = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "lowpass"; f.frequency.setValueAtTime(700 + S.x * 2600, t); f.frequency.exponentialRampToValueAtTime(350, t + 0.3); f.Q.value = 4;
    hp2.type = "highpass"; hp2.frequency.value = 180;
    env(g, t, acc ? 0.2 : 0.15, 0.002, 0.2);
    for (const n of chord) for (const det of [-9, 0, 9]) {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = ROOT * 2 * 2 ** (n / 12); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + 0.45);
    }
    f.connect(hp2).connect(g).connect(G.pg.stab); const send = ctx.createGain(); send.gain.value = (0.6 + S.shape.stab * 0.8) * partGain("stab"); g.connect(send).connect(G.dIn);
    const rs = ctx.createGain(); rs.gain.value = 0.4 * partGain("stab"); g.connect(rs).connect(G.revIn);
  }
  function riser(t, dur) {
    const n = noise(); n.loop = true; const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "bandpass"; f.Q.value = 4; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(10000, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
    n.connect(f).connect(g).connect(G.out); n.start(t); n.stop(t + dur + 0.1);
    const o = ctx.createOscillator(), og = ctx.createGain(); o.type = "sawtooth"; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, t + dur);
    const of = ctx.createBiquadFilter(); of.type = "lowpass"; of.frequency.setValueAtTime(400, t); of.frequency.exponentialRampToValueAtTime(6000, t + dur);
    g.gain && (og.gain.setValueAtTime(0.0001, t), og.gain.exponentialRampToValueAtTime(0.08, t + dur), og.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.03));
    o.connect(of).connect(og).connect(G.out); o.start(t); o.stop(t + dur + 0.1);
  }
  function impact(t) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(32, t + 1.4);
    env(g, t, 0.95, 0.003, 1.6); o.connect(g).connect(G.out); o.start(t); o.stop(t + 1.8);
    const n = noise(), f = ctx.createBiquadFilter(), cg = ctx.createGain(); f.type = "highpass"; f.frequency.value = 3500;
    env(cg, t, 0.35, 0.002, 1.4); n.connect(f).connect(cg).connect(G.out); cg.connect(G.revIn); n.start(t); n.stop(t + 1.5);
  }

  // ------------------------------------------------------------------ the clock
  const stepDur = () => 60 / S.bpm / 4;
  const rnd16 = Array.from({ length: 16 }, (_, i) => ((i * 9301 + 49297) % 233280) / 233280);
  let nextT = 0, timer = 0; const queue = [];
  function scheduleStep(st, t) {
    const inBuild = S.phase === "build", inDrop = S.phase === "drop";
    const p = S.pat, on = (l) => S.on.has(l) || (inDrop && (l === "clap" || l === "stab" || l === "kick" || l === "hats"));
    const at = (l) => p[l][st];
    if (on("kick") && at("kick") && !(inBuild && S.phaseStep >= 16)) kick(t, at("kick") === 2);
    if (on("rumble") && at("rumble") && !inBuild) rumble(t, at("rumble") === 2);
    if (on("hats")) {
      if (at("hats")) hat(t, at("hats") === 2, at("hats") === 2 || inDrop);
      else if (rnd16[st] < S.y * 0.7 - 0.05) hat(t, false, false, 0.4); // the more driving, the busier the hats
    }
    if (inBuild) { // a snare-style roll that tightens: quarters, then eighths, then sixteenths
      const k = S.phaseStep, every = k < 8 ? 4 : k < 16 ? 2 : 1;
      if (k % every === 0) clap(t, false, 0.35 + 0.65 * (k / 32));
    } else if (on("clap") && at("clap")) clap(t, at("clap") === 2);
    if (on("acid") && at("acid") && !(inBuild && S.phaseStep >= 24)) acid(t, at("acid") === 2, st, st > 0 && !!p.acid[st - 1] && at("acid") === 2);
    if (on("stab") && at("stab")) stab(t, at("stab") === 2);
  }
  function tick() {
    while (nextT < ctx.currentTime + 0.12) {
      const st = S.step;
      const swingOff = st % 2 === 1 ? (S.swing - 0.5) * stepDur() : 0;
      if (S.phase === "build" && S.phaseStep === 0) { riser(nextT, stepDur() * 32); G.hp.frequency.setValueAtTime(20, nextT); G.hp.frequency.exponentialRampToValueAtTime(700, nextT + stepDur() * 31); }
      if (S.phase === "drop" && S.phaseStep === 0) { impact(nextT); G.hp.frequency.cancelScheduledValues(nextT); G.hp.frequency.setValueAtTime(20, nextT); G.lp.frequency.setTargetAtTime(17000, nextT, 0.02); }
      scheduleStep(st, nextT + swingOff);
      queue.push({ st, t: nextT + swingOff, phase: S.phase });
      nextT += stepDur();
      S.step = (st + 1) % 16;
      if (S.phase !== "loop") {
        S.phaseStep++;
        if (S.phase === "build" && S.phaseStep >= 32) { S.phase = "drop"; S.phaseStep = 0; setTimeout(render, Math.max(0, (nextT - ctx.currentTime) * 1000)); }
        else if (S.phase === "drop" && S.phaseStep >= 128) { S.phase = "loop"; S.phaseStep = 0; applyXY(); applyFx(); setTimeout(render, Math.max(0, (nextT - ctx.currentTime) * 1000)); }
      }
    }
  }
  async function start() {
    if (!ctx) build();
    if (ctx.state === "suspended") await ctx.resume();
    S.playing = true; S.step = 0; nextT = ctx.currentTime + 0.06; rumbleLevel();
    timer = setInterval(tick, 25); tick(); render();
  }
  function stop() {
    S.playing = false; clearInterval(timer); queue.length = 0; S.phase = "loop"; S.phaseStep = 0;
    if (G) { G.hp.frequency.cancelScheduledValues(0); G.hp.frequency.value = 20; applyXY(true); }
    render();
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden && S.playing) stop(); });

  // ------------------------------------------------------------------ the light pad (XY)
  function applyXY(now) {
    const pad = $("#jam-pad");
    pad.style.setProperty("--px", `${(S.x * 100).toFixed(1)}%`); pad.style.setProperty("--py", `${((1 - S.y) * 100).toFixed(1)}%`);
    pad.setAttribute("aria-valuenow", String(Math.round(S.x * 100)));
    pad.setAttribute("aria-valuetext", `${Math.round(S.x * 100)}% bright, ${Math.round(S.y * 100)}% driving`);
    $(".r-f").textContent = `${Math.round(S.x * 100)}%`; $(".r-d").textContent = `${Math.round(S.y * 100)}%`;
    if (!G || S.phase === "drop") return;
    const f = 260 * 2 ** (S.x * 6);
    if (now) G.lp.frequency.value = f; else G.lp.frequency.setTargetAtTime(f, ctx.currentTime, 0.04);
    G.revIn.gain.setTargetAtTime((0.12 + (1 - S.y) * 0.3) * S.rev * 2.5, ctx.currentTime, 0.1);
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
    const v = VIBES[k]; S.vibe = k; S.bpm = v.bpm; S.x = v.x; S.y = v.y; S.on = new Set(v.on);
    for (const l of LANES) S.pat[l] = P(v.p[l].slice(0, 16));
    applyXY(); rumbleLevel(); render(); drawGrid();
  }
  function rumbleLevel() { if (G) G.rumIn.gain.setTargetAtTime(S.on.has("rumble") ? (0.55 + S.shape.rumble * 0.6) * partGain("rumble") : 0, ctx.currentTime, 0.05); }
  $$(".vibe").forEach((b) => b.addEventListener("click", () => { setVibe(b.dataset.vibe); if (!S.playing) start(); }));
  $$(".part").forEach((b) => b.addEventListener("click", () => { const l = b.dataset.part; S.on.has(l) ? S.on.delete(l) : S.on.add(l); rumbleLevel(); render(); drawGrid(); }));
  $("#jam-play").addEventListener("click", () => (S.playing ? stop() : start()));
  const tempo = (d) => { S.bpm = Math.min(150, Math.max(110, S.bpm + d)); render(); };
  $(".jt-dn").addEventListener("click", () => tempo(-1)); $(".jt-up").addEventListener("click", () => tempo(1));
  $(".j-swing").addEventListener("input", (e) => { S.swing = e.target.value / 100; $(".r-swing").textContent = `${e.target.value}%`; });
  $(".j-key").addEventListener("change", (e) => { ROOT = ROOTS[e.target.value] || ROOTS.A; drawGrid(); });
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
  const rootIx = () => Math.round(12 * Math.log2(ROOT / 55) + 120) % 12;
  function buildGrid() {
    const g = $("#jam-grid");
    const head = document.createElement("div"); head.className = "g-head";
    head.innerHTML = `<span></span><div class="g-nums">${Array.from({ length: 16 }, (_, i) => `<span>${i + 1}</span>`).join("")}</div><span></span>`;
    g.append(head);
    LANES.forEach((l, li) => {
      const row = document.createElement("div"); row.className = "g-lane"; row.dataset.lane = l;
      const nm = document.createElement("button"); nm.type = "button"; nm.className = "g-name"; nm.dataset.part = l; nm.innerHTML = `<i aria-hidden="true"></i>${names[l]}`;
      nm.addEventListener("click", () => { S.on.has(l) ? S.on.delete(l) : S.on.add(l); rumbleLevel(); render(); drawGrid(); });
      const cells = document.createElement("div"); cells.className = "g-cells";
      for (let i = 0; i < 16; i++) {
        const c = document.createElement("button"); c.type = "button"; c.className = "g-cell"; c.dataset.i = String(i);
        c.setAttribute("aria-label", `${names[l]}, ${W.step} ${i + 1}`);
        c.addEventListener("click", (e) => { const v = S.pat[l][i]; S.pat[l][i] = e.shiftKey ? (v === 2 ? 1 : 2) : v ? 0 : 1; if (S.pat[l][i]) S.on.add(l); rumbleLevel(); render(); drawGrid(); });
        cells.append(c);
      }
      const kn = document.createElement("label"); kn.className = "g-knob";
      kn.innerHTML = `<input type="range" min="0" max="100" value="${Math.round(S.shape[l] * 100)}" aria-label="${names[l]}: ${W.shape[li]}"><small>${W.shape[li]}</small>`;
      kn.querySelector("input").addEventListener("input", (e) => { S.shape[l] = e.target.value / 100; });
      row.append(nm, cells, kn); g.append(row);
    });
    const bar = document.createElement("div"); bar.className = "g-bar";
    bar.innerHTML = `<button type="button" class="g-btn" data-act="mutate">${W.mutate} ↻</button><button type="button" class="g-btn" data-act="clear">${W.clear}</button><p class="g-hint">${W.hint}</p>`;
    bar.querySelector('[data-act="mutate"]').addEventListener("click", () => {
      for (const l of ["hats", "acid", "rumble"]) for (let k = 0; k < 3; k++) { const i = (Math.random() * 16) | 0; S.pat[l][i] = S.pat[l][i] ? 0 : Math.random() < 0.3 ? 2 : 1; }
      drawGrid();
    });
    bar.querySelector('[data-act="clear"]').addEventListener("click", () => { for (const l of LANES) if (l !== "kick") S.pat[l].fill(0); drawGrid(); });
    g.append(bar);
  }
  function drawGrid() {
    for (const row of $$(".g-lane")) {
      const l = row.dataset.lane; row.classList.toggle("muted", !S.on.has(l));
      row.querySelector(".g-name").setAttribute("aria-pressed", String(S.on.has(l)));
      row.querySelectorAll(".g-cell").forEach((c, i) => {
        const v = S.pat[l][i]; c.classList.toggle("on", v > 0); c.classList.toggle("ac", v === 2); c.setAttribute("aria-pressed", String(v > 0));
        c.textContent = l === "acid" && v ? NOTE[(ACID_NOTES[i] + rootIx()) % 12] : "";
      });
    }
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
      meter();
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
  // output level: RMS of the master signal as LED segments (-36 to 0 dBFS), with a falling peak marker
  const mcv = $(".j-meter"); let tbuf = null, peakHold = 0;
  function meter() {
    if (!mcv) return;
    const r = mcv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (mcv.width !== Math.round(r.width * dpr)) { mcv.width = Math.round(r.width * dpr); mcv.height = Math.round(r.height * dpr); }
    const m2 = mcv.getContext("2d"), w = mcv.width, h = mcv.height;
    let pk = 0, sq = 0;
    if (G && S.playing) { tbuf = tbuf || new Float32Array(G.an.fftSize); G.an.getFloatTimeDomainData(tbuf); for (const x of tbuf) { const a = Math.abs(x); if (a > pk) pk = a; sq += x * x; } }
    else { peakHold = 0; tbuf = tbuf || new Float32Array(1); }
    const rms = Math.sqrt(sq / tbuf.length), toX = (v) => Math.max(0, Math.min(1, (20 * Math.log10(v + 1e-9) + 36) / 36));
    peakHold = Math.max(toX(pk), peakHold - 0.015);
    const N = 24, gap = 2 * dpr, sw = (w - gap * (N - 1)) / N, lit = toX(rms) * N;
    m2.clearRect(0, 0, w, h);
    for (let i = 0; i < N; i++) {
      const on = i < lit, col = i >= N - 2 ? "#ff5b4a" : i >= N - 6 ? "#ffcb78" : "#6dd36a";
      m2.fillStyle = on ? col : "rgba(233,235,228,.08)"; m2.fillRect(i * (sw + gap), 0, sw, h);
    }
    m2.fillStyle = "#e9ebe4"; m2.fillRect(Math.min(w - 2 * dpr, peakHold * w), 0, 2 * dpr, h);
  }
  if (location.search.includes("jamdebug")) window.__jam = { G: () => G, S, setVibe, rms: () => { const b = new Float32Array(G.an.fftSize); G.an.getFloatTimeDomainData(b); let q = 0; for (const x of b) q += x * x; return Math.sqrt(q / b.length); } }; // test hook: level checks in CI
  setVibe("hypnotic"); buildGrid(); drawGrid(); render(); requestAnimationFrame(frame);
  window.addEventListener("load", meter); // the empty meter before anything plays
})();
