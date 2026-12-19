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
  const ROOT = 55; // A1
  const P = (s) => s.split("").map((c) => (c === "x" ? 1 : c === "X" ? 2 : 0));
  const ACID_NOTES = [12, 0, 15, 12, 0, 19, 0, 22, 12, 0, 12, 15, 0, 17, 19, 0]; // semitones above A1
  const VIBES = {
    warehouse: { bpm: 130, x: 0.3, y: 0.62, on: ["kick", "rumble", "hats"],
      p: { kick: "X...x...X...x...", rumble: ".xx..xx..xx..xx.", hats: "..x...x...x...x.", clap: "....x.......x...", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....." } },
    hypnotic: { bpm: 128, x: 0.5, y: 0.45, on: ["kick", "rumble", "hats", "acid"],
      p: { kick: "X...x...X...x...", rumble: ".x.x.x.x.x.x.x.x", hats: "..x...X...x...Xx", clap: "....x.......x...", acid: "x.x..X.x..x..X..", stab: "......x.......x." } },
    acid: { bpm: 132, x: 0.62, y: 0.7, on: ["kick", "hats", "clap", "acid"],
      p: { kick: "X...x...X...x...", rumble: ".xx..xx..xx..xx.", hats: "..x...x...x...xx", clap: "....x.......x...", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....." } },
    peak: { bpm: 135, x: 0.78, y: 0.85, on: ["kick", "rumble", "hats", "clap", "stab"],
      p: { kick: "X...x...X...x...", rumble: ".xx..xx..xx..xx.", hats: "..X...X...X...X.", clap: "....X.......X..x", acid: "x.Xx.x.Xx.xX.xx.", stab: "...x......x....x." } },
  };
  const S = {
    vibe: "hypnotic", bpm: 128, x: 0.5, y: 0.45, swing: 0.54,
    on: new Set(), pat: {}, shape: { kick: 0.4, rumble: 0.6, hats: 0.45, clap: 0.35, acid: 0.6, stab: 0.5 },
    playing: false, phase: "loop", phaseStep: 0, step: 0,
  };

  // ------------------------------------------------------------------ audio graph (built on first Play)
  let ctx = null, G = null, noiseBuf = null;
  function build() {
    ctx = new AC();
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -14; out.ratio.value = 4; out.attack.value = 0.004; out.release.value = 0.18;
    const master = ctx.createGain(); master.gain.value = 0.62;
    const an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.78;
    out.connect(master).connect(an).connect(ctx.destination);
    // music bus: everything but the kick goes through the macro filter and the build's high-pass
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 20; hp.Q.value = 0.8;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 0.9;
    const bus = ctx.createGain(); bus.connect(hp).connect(lp).connect(out);
    const kbus = ctx.createGain(); kbus.connect(out); // the kick stays punchy: it skips the dark/bright filter
    // reverb (generated impulse) and a dub delay for the stab
    const rev = ctx.createConvolver(); rev.buffer = impulse(2.6, 2.4);
    const revIn = ctx.createGain(); revIn.gain.value = 0.25; revIn.connect(rev).connect(lp);
    const dly = ctx.createDelay(1.5); const fb = ctx.createGain(); fb.gain.value = 0.42;
    const dlf = ctx.createBiquadFilter(); dlf.type = "bandpass"; dlf.frequency.value = 1400; dlf.Q.value = 0.7;
    const dIn = ctx.createGain(); dIn.gain.value = 0.5;
    dIn.connect(dly).connect(dlf).connect(fb).connect(dly); dlf.connect(lp);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    G = { out, master, an, hp, lp, bus, kbus, revIn, dly, dIn };
    applyXY(true);
  }
  function impulse(sec, decay) {
    const len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay; }
    return b;
  }
  const noise = () => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s; };
  const env = (g, t, peak, a, dec) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); };

  // ------------------------------------------------------------------ voices
  function kick(t, acc) {
    const o = ctx.createOscillator(), g = ctx.createGain(), sh = ctx.createWaveShaper();
    const drive = 1.5 + S.y * 4; const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * drive) / Math.tanh(drive); }
    sh.curve = curve;
    o.frequency.setValueAtTime(165, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.075); o.frequency.exponentialRampToValueAtTime(42, t + 0.4);
    env(g, t, acc ? 1 : 0.85, 0.002, 0.28 + S.shape.kick * 0.5);
    o.connect(sh).connect(g).connect(G.kbus); o.start(t); o.stop(t + 1);
    const c = noise(), cg = ctx.createGain(), cf = ctx.createBiquadFilter(); cf.type = "highpass"; cf.frequency.value = 3500;
    env(cg, t, 0.25, 0.001, 0.012); c.connect(cf).connect(cg).connect(G.kbus); c.start(t); c.stop(t + 0.05);
  }
  function rumble(t, acc) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = "sawtooth"; o.frequency.value = ROOT; f.type = "lowpass"; f.frequency.value = 120 + S.shape.rumble * 260; f.Q.value = 2;
    env(g, t, (acc ? 0.5 : 0.38) * (0.6 + S.y * 0.6), 0.004, 0.1 + S.shape.rumble * 0.14);
    o.connect(f).connect(g).connect(G.bus); g.connect(G.revIn); o.start(t); o.stop(t + 0.5);
  }
  function hat(t, acc, open) {
    const n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "highpass"; f.frequency.value = 7200;
    const dec = open ? 0.12 + S.shape.hats * 0.3 : 0.03 + S.shape.hats * 0.03;
    env(g, t, acc ? 0.32 : 0.2, 0.001, dec); n.connect(f).connect(g).connect(G.bus); n.start(t); n.stop(t + dec + 0.05);
  }
  function clap(t, acc, lvl = 1) {
    const n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "bandpass"; f.frequency.value = 1600; f.Q.value = 1.2;
    g.gain.setValueAtTime(0.0001, t);
    for (let k = 0; k < 3; k++) { g.gain.exponentialRampToValueAtTime(0.55 * lvl * (acc ? 1.2 : 1), t + k * 0.011 + 0.001); g.gain.exponentialRampToValueAtTime(0.06, t + k * 0.011 + 0.009); }
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2 + S.shape.clap * 0.2);
    n.connect(f).connect(g).connect(G.bus); const send = ctx.createGain(); send.gain.value = 0.3 + S.shape.clap; g.connect(send).connect(G.revIn);
    n.start(t); n.stop(t + 0.5);
  }
  let acidLast = null;
  function acid(t, acc, step, slide) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = "sawtooth"; const fr = ROOT * 2 ** (ACID_NOTES[step] / 12);
    if (slide && acidLast) o.frequency.setValueAtTime(acidLast, t); else o.frequency.setValueAtTime(fr, t);
    o.frequency.exponentialRampToValueAtTime(fr, t + (slide ? 0.06 : 0.001)); acidLast = fr;
    const base = 180 + S.shape.acid * 500 + S.x * 500, peak = base + (acc ? 3200 : 1700) * (0.5 + S.y * 0.6);
    f.type = "lowpass"; f.Q.value = 14 + S.shape.acid * 8;
    f.frequency.setValueAtTime(peak, t); f.frequency.exponentialRampToValueAtTime(base, t + 0.18);
    const st = stepDur();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(acc ? 0.3 : 0.2, t + 0.004); g.gain.setValueAtTime(acc ? 0.3 : 0.2, t + st * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + st * 0.98);
    o.connect(f).connect(g).connect(G.bus); const send = ctx.createGain(); send.gain.value = 0.35; g.connect(send).connect(G.dIn);
    o.start(t); o.stop(t + st + 0.05);
  }
  function stab(t, acc) {
    const chord = [12, 15, 19, 22]; // A minor 7
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "lowpass"; f.frequency.setValueAtTime(900 + S.x * 3000, t); f.frequency.exponentialRampToValueAtTime(400, t + 0.25); f.Q.value = 3;
    env(g, t, acc ? 0.22 : 0.16, 0.003, 0.22);
    for (const n of chord) for (const det of [-7, 7]) {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = ROOT * 2 * 2 ** (n / 12); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + 0.5);
    }
    f.connect(g).connect(G.bus); const send = ctx.createGain(); send.gain.value = 0.4 + S.shape.stab * 0.7; g.connect(send).connect(G.dIn);
  }
  function riser(t, dur) {
    const n = noise(); n.loop = true; const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = "bandpass"; f.Q.value = 3; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(9000, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.28, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    n.connect(f).connect(g).connect(G.out); n.start(t); n.stop(t + dur + 0.1);
  }
  function impact(t) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 1.2);
    env(g, t, 0.9, 0.004, 1.4); o.connect(g).connect(G.out); o.start(t); o.stop(t + 1.6);
    const n = noise(), f = ctx.createBiquadFilter(), cg = ctx.createGain(); f.type = "highpass"; f.frequency.value = 4000;
    env(cg, t, 0.3, 0.002, 1.1); n.connect(f).connect(cg).connect(G.out); cg.connect(G.revIn); n.start(t); n.stop(t + 1.3);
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
      else if (rnd16[st] < S.y * 0.55 - 0.1 && st % 2 === 1) hat(t, false, false); // the more driving, the busier the hats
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
        else if (S.phase === "drop" && S.phaseStep >= 128) { S.phase = "loop"; S.phaseStep = 0; applyXY(); setTimeout(render, Math.max(0, (nextT - ctx.currentTime) * 1000)); }
      }
    }
  }
  async function start() {
    if (!ctx) build();
    if (ctx.state === "suspended") await ctx.resume();
    S.playing = true; S.step = 0; nextT = ctx.currentTime + 0.06;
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
    G.revIn.gain.setTargetAtTime(0.12 + (1 - S.y) * 0.3, ctx.currentTime, 0.1);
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
    applyXY(); render(); drawGrid();
  }
  $$(".vibe").forEach((b) => b.addEventListener("click", () => { setVibe(b.dataset.vibe); if (!S.playing) start(); }));
  $$(".part").forEach((b) => b.addEventListener("click", () => { const l = b.dataset.part; S.on.has(l) ? S.on.delete(l) : S.on.add(l); render(); drawGrid(); }));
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
  function buildGrid() {
    const g = $("#jam-grid");
    const head = document.createElement("div"); head.className = "g-head";
    head.innerHTML = `<span></span><div class="g-nums">${Array.from({ length: 16 }, (_, i) => `<span>${i + 1}</span>`).join("")}</div><span></span>`;
    g.append(head);
    LANES.forEach((l, li) => {
      const row = document.createElement("div"); row.className = "g-lane"; row.dataset.lane = l;
      const nm = document.createElement("button"); nm.type = "button"; nm.className = "g-name"; nm.dataset.part = l; nm.innerHTML = `<i aria-hidden="true"></i>${names[l]}`;
      nm.addEventListener("click", () => { S.on.has(l) ? S.on.delete(l) : S.on.add(l); render(); drawGrid(); });
      const cells = document.createElement("div"); cells.className = "g-cells";
      for (let i = 0; i < 16; i++) {
        const c = document.createElement("button"); c.type = "button"; c.className = "g-cell"; c.dataset.i = String(i);
        c.setAttribute("aria-label", `${names[l]}, ${W.step} ${i + 1}`);
        c.addEventListener("click", (e) => { const v = S.pat[l][i]; S.pat[l][i] = e.shiftKey ? (v === 2 ? 1 : 2) : v ? 0 : 1; if (S.pat[l][i]) S.on.add(l); render(); drawGrid(); });
        cells.append(c);
      }
      const kn = document.createElement("label"); kn.className = "g-knob";
      kn.innerHTML = `<input type="range" min="0" max="100" value="${Math.round(S.shape[l] * 100)}" aria-label="${names[l]}: ${W.shape[li]}"><small>${W.shape[li]}</small>`;
      kn.querySelector("input").addEventListener("input", (e) => { S.shape[l] = e.target.value / 100; });
      row.append(nm, cells, kn); g.append(row);
    });
    const bar = document.createElement("div"); bar.className = "g-bar";
    bar.innerHTML = `<label class="g-swing">${W.swing} <input type="range" min="50" max="70" value="${Math.round(S.swing * 100)}"> <output>${Math.round(S.swing * 100)}%</output></label>
      <button type="button" class="g-btn" data-act="mutate">${W.mutate} ↻</button><button type="button" class="g-btn" data-act="clear">${W.clear}</button><p class="g-hint">${W.hint}</p>`;
    bar.querySelector("input").addEventListener("input", (e) => { S.swing = e.target.value / 100; bar.querySelector("output").textContent = `${e.target.value}%`; });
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
        c.textContent = l === "acid" && v ? NOTE[ACID_NOTES[i] % 12] : "";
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
  setVibe("hypnotic"); buildGrid(); drawGrid(); render(); requestAnimationFrame(frame);
})();
