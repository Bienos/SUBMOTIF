// SUBMOTIF landing page: the DJ booth (ADR-109). Two decks of synthesised hard techno and a club-style mixer, in Web Audio.
// Every sound is synthesised live (no samples, no network) and scheduled ahead on the audio clock. A browser demonstration,
// not SUBMOTIF's audio engine. CSP: no inline styles; positions and knob angles go through CSSOM custom properties.
//
// Signal flow (one AudioContext):
//   deck engine (kick bus, rumble, drums, synths, its own reverb and echo) -> deck out
//   -> channel: trim -> 3-band isolator (Linkwitz-Riley splits, kill at full left) -> bipolar filter (LPF left, HPF right)
//      -> channel fader -> crossfader -> master bus;  post-fader meter tap;  beat-FX send/insert per channel or master
//   -> master: beat FX return -> master level -> soft clip -> limiter -> L/R meters -> speakers.
// The styles, their kits and their arrangements: RESEARCH/R45_HARD_TECHNO_REFERENCES.md. The patterns are original.
(() => {
  const box = document.getElementById("booth-box");
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!box || !AC) return;
  const pl = document.documentElement.lang === "pl";
  const L = pl
    ? { play: "Odtwórz", pause: "Pauza", bar: "takt", auto: "Auto-mix", autoStop: "Zatrzymaj auto-mix", sec: { intro: "Intro", build: "Wejście", main: "Główna", break: "Przerwa", drop: "Drop", outro: "Outro" },
        cap: { idle: "", wait: "Auto-mix: deck {b} wejdzie na początku następnej frazy.", in: "Takty 1–8: deck {b} wchodzi z wyciętym basem, góra powoli się otwiera.",
               swap: "Takt 9: zamiana basu na raz. Bas decku {a} znika, bas decku {b} wchodzi.", out: "Takty 9–16: deck {a} odchodzi przez filtr górnoprzepustowy i suwak.", done: "Gotowe. Gra deck {b}." },
        load: "Załaduj na deck", loaded: "na decku", stopped: "zatrzymany" }
    : { play: "Play", pause: "Pause", bar: "bar", auto: "Auto-mix", autoStop: "Stop auto-mix", sec: { intro: "Intro", build: "Build", main: "Main", break: "Break", drop: "Drop", outro: "Outro" },
        cap: { idle: "", wait: "Auto-mix: deck {b} comes in at the start of the next phrase.", in: "Bars 1–8: deck {b} comes in with its bass cut; its highs open slowly.",
               swap: "Bar 9: bass swap on the downbeat. Deck {a}'s bass goes, deck {b}'s comes in.", out: "Bars 9–16: deck {a} leaves through the high-pass filter and its fader.", done: "Done. Deck {b} is playing." },
        load: "Load to deck", loaded: "on deck", stopped: "stopped" };
  const $ = (s, r = box) => r.querySelector(s);
  const $$ = (s, r = box) => Array.from(r.querySelectorAll(s));
  box.hidden = false;
  document.querySelector("#booth .booth-nojs")?.setAttribute("hidden", "");
  // The booth is a second view of the loop-maker section (the loop maker stays the default). Switching stops the other view's sound.
  const jamSec = document.getElementById("jam"), view = document.getElementById("booth"), sw = jamSec?.querySelector(".sv");
  function showView(v) {
    if (!jamSec || !view) return;
    const booth = v === "booth";
    if (booth) { const jp = document.getElementById("jam-play"); if (jp?.getAttribute("aria-pressed") === "true") jp.click(); }
    else if (M) { S.auto = null; for (const d of Object.values(M.deck)) if (d.playing) { d.playing = false; d.silence(); } if (S.fx.on) { S.fx.on = false; applyFx(); } render(); }
    jamSec.classList.toggle("show-booth", booth); view.hidden = !booth;
    sw?.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sv === v)));
    if (booth) requestAnimationFrame(() => { for (const id of ["A", "B"]) drawOverview(id); });
  }
  if (sw) { sw.hidden = false; sw.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => showView(b.dataset.sv))); }
  document.querySelectorAll('a[href="#booth"]').forEach((a) => a.addEventListener("click", () => showView("booth")));
  document.querySelectorAll('a[href="#jam"]').forEach((a) => a.addEventListener("click", () => showView("jam")));

  // ------------------------------------------------------------------ small helpers
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hash = (...k) => { let h = 2166136261; for (const v of k) { h ^= v | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); } return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const P = (s) => s.split("").map((c) => ({ x: 1, X: 2, o: 3, g: 4 })[c] || 0); // x hit, X accent, o open hat, g ghost
  function softClip(k) { const c = new Float32Array(2048); for (let i = 0; i < 2048; i++) { const u = (i / 1023.5 - 1) * 2; c[i] = Math.tanh(u * k) / k / 2; } return c; }
  function tanhCurve(k) { const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } return c; }
  function hardCurve(k, asym = 0) { // drive into a clipper with a short soft knee; asym adds even harmonics (tube-like "tonk")
    const c = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) { const x = (i / 1023.5 - 1) * k + asym; const y = Math.abs(x) < 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((Math.abs(x) - 0.8) / 0.2)); c[i] = y; }
    const mid = c[1024]; for (let i = 0; i < 2048; i++) c[i] -= mid; return c;
  }
  const crushCache = {};
  function crushCurve(bits) { if (bits >= 16) return null; if (crushCache[bits]) return crushCache[bits]; const n = 32768, lv = 2 ** (bits - 1), c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.round(x * lv) / lv; } return (crushCache[bits] = c); }
  const holdAt = (p, t) => { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t); };
  const NOTES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
  const CAMELOT_MINOR = { 9: "8A", 4: "9A", 11: "10A", 6: "11A", 1: "12A", 8: "1A", 3: "2A", 10: "3A", 5: "4A", 0: "5A", 7: "6A", 2: "7A" };

  // ------------------------------------------------------------------ styles (RESEARCH/R45_HARD_TECHNO_REFERENCES.md, section 3)
  // Four styles, each a kit, a set of lanes and an arrangement. Pattern letters: X accent, x hit, g ghost (about -10 dB), o open hat,
  // . rest; 16 steps per bar. Lane options: p = pattern variants; alt = the variant follows the bar (bar % n) instead of the section;
  // on = a bar mask cycled over bars ("01" = every second bar); blk = n-bar blocks switched on and off per block (bleeps, stabs);
  // sw = swung: only percussion swings (R45 3a: kick, clap and bass stay straight); n = notes (semitones above the track's root).
  // Kit numbers: kick start/end (end = the track's root in octave 1, 46-58 Hz), pitch-drop time constants, hold and tail, drive stages
  // (t = tanh, h = hard clip, with their gains: R45's "nested distortion" for the raw style), rumble (reverb length, drive, low-pass,
  // level, recovery after each kick as a fraction of a beat), hats (high-pass, decays as time constants), crusher bits, output trim (dB).
  const SECS = ["intro", "build", "main", "break", "drop", "outro"];
  const STYLES = {
    groove: { // Chlär / Yanamaste type hard groove: no let-up, short break, the percussion swings
      swing: 0.57, bars: [16, 16, 32, 8, 32, 16], riser: 4,
      kit: { kStart: 220, kSnap: 0.003, kBody: 0.011, kHold: 0.03, kTail: 0.06, kStages: [["t", 1.9]], kClick: 0.3, kLv: 0.85,
        rumLen: 1.5, rumDrive: 2, rumLp: 120, rum: 0.25, rumRel: 0.35, hatTone: 8000, hatDec: 0.0075, openDec: 0.045, hatLv: 0.85, rideLv: 1, rideTail: 0.09,
        shakLv: 0.8, clapLv: 1, crush: 12, wide: 0.7, trim: 2.5, revSend: 0.25, revLen: 1.4, echoFb: 0.35 },
      sec: { intro: ["kick", "hat", "ride", "perc2"], build: ["kick", "rumble", "hat", "open", "ride", "clap", "perc", "shaker", "perc2", "bass"],
             main: ["kick", "rumble", "hat", "open", "ride", "clap", "perc", "shaker", "perc2", "bass", "synth", "vox"],
             break: ["hat", "open", "perc", "shaker", "synth", "vox"], drop: ["kick", "rumble", "hat", "open", "ride", "clap", "perc", "shaker", "perc2", "bass", "synth", "vox"],
             outro: ["kick", "rumble", "hat", "ride", "perc", "perc2"] },
      L: { kick: { p: ["X...X...X...X..."], fill: "X...X...X...X..x" }, bass: { p: ["..x..x.x..x...x.", "..x.x..x..x.x.x.", ".xx...x..xx...x."], v: "midbass", n: [0, 0, 0, 0, 0, 12, 0, 0, 0, 0, 0, 0, 0, 0, 12, 0] },
           hat: { p: ["xgxgxgxgxgxgxgxg", "xgxxxgxgxgxxxgxg"], sw: 1 }, open: { p: ["..o...o...o...o."] }, ride: { p: ["x...x...x...x...", "x...x...x...x.x."] },
           clap: { p: ["....x.......x...", "....x.......X..."], alt: 1 }, perc: { p: ["..x.x..x..x.x..x", "..x.x..x..x.x.xx", "x.x..x.x.x.x..x."], v: "conga", sw: 1, n: [0, 0, 7, 0, 5, 0, 0, 7, 0, 0, 12, 0, 7, 0, 5, 7] },
           shaker: { p: ["gxgxgxgxgxgxgxgx"], sw: 1 }, perc2: { p: ["..............x."], v: "tom", on: "01", n: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7, 0] },
           synth: { p: ["......x....x..x.", "......x..x...x..", "...x....x.x....x"], v: "bleep", blk: 2, n: [0, 0, 0, 0, 0, 0, 12, 0, 0, 15, 0, 7, 0, 10, 19, 0] },
           vox: { p: ["..........x....."], v: "vox", on: "0001" } } },
    rave: { // Dax J type rave / hard techno: rigid, a synthesised break layer, distorted acid, a 90s stab, a hoover in the builds
      swing: 0.51, bars: [16, 16, 32, 16, 32, 16], riser: 8,
      kit: { kStart: 260, kSnap: 0.003, kBody: 0.012, kHold: 0.025, kTail: 0.055, kStages: [["t", 2.4], ["h", 1.7]], kClick: 0.4, 
        kLv: 0.65, brkLv: 1.6, rumLen: 3, rumDrive: 4, rumLp: 100, rum: 0.12, rumRel: 0.25, hatTone: 9000, hatDec: 0.008, openDec: 0.03, hatLv: 2.4, rideLv: 0.6, rideTail: 0.07,
        shakLv: 0.4, clapLv: 1.1, crush: 12, wide: 0.6, trim: 2, revSend: 0.35, revLen: 2.2, echoFb: 0.3 },
      sec: { intro: ["kick", "hat", "perc"], build: ["kick", "rumble", "hat", "open", "clap", "perc", "hoover", "synth"],
             main: ["kick", "rumble", "hat", "open", "clap", "perc", "synth", "stab"], break: ["synth", "stab", "hoover", "perc"],
             drop: ["kick", "rumble", "hat", "open", "clap", "perc", "synth", "stab"], outro: ["kick", "rumble", "hat", "perc"] },
      L: { kick: { p: ["X...X...X...X..."] }, hat: { p: ["..x...x...x...x."] }, open: { p: ["......o.......o."] },
           clap: { p: ["....X.......X..."] }, perc: { p: ["g.x...gg..x.g..g", "g.x...gg..X.g.gg", "g.x.g.gg..x...gx"], v: "brk", alt: 1 },
           synth: { p: ["x.xX.x.x.XxX.x.x"], v: "acid", n: [0, 0, 12, 12, 0, 3, 0, 10, 0, 7, 0, 12, 0, 3, 0, 5], slide: [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0] },
           stab: { p: ["X.....X.....X...", "X..X......X.....", "X...X.....X....."], v: "stab", on: "1100" }, hoover: { p: ["x..............."], v: "hoover", on: "1000" } } },
    raw: { // Alarico type dark / raw hard techno: nested-distortion kick, long rumble, dry 16th hats, tribal toms, a 3-step metal tick
      swing: 0.5, bars: [16, 16, 32, 16, 32, 16], riser: 8,
      kit: { kStart: 300, kSnap: 0.003, kBody: 0.013, kHold: 0.035, kTail: 0.065, kStages: [["t", 2], ["t", 2], ["t", 1.6], ["h", 1.8]], kClick: 0.35, kLv: 0.62,
        rumLen: 4.5, rumDrive: 5, rumLp: 160, rum: 0.55, rumRel: 0.25, hatTone: 7000, hatDec: 0.009, openDec: 0.035, hatLv: 2.8, rideLv: 1.4, tomLv: 1.8, wireLv: 3.2, pres: 9, rideTail: 0.05,
        shakLv: 0, clapLv: 1.6, crush: 8, wide: 0.95, tickLv: 2.2, trim: -1, revSend: 0.3, revLen: 3, echoFb: 0.4 },
      sec: { intro: ["kick", "hat", "perc2"], build: ["kick", "rumble", "hat", "open", "perc", "perc2", "clap"],
             main: ["kick", "rumble", "hat", "open", "ride", "perc", "perc2", "clap", "synth", "vox"], break: ["perc", "perc2", "synth", "vox", "ride"],
             drop: ["kick", "rumble", "hat", "open", "ride", "perc", "perc2", "clap", "synth", "vox"], outro: ["kick", "rumble", "hat", "perc2"] },
      L: { kick: { p: ["X...X...X...X..."] }, hat: { p: ["xxXxxxXxxxXxxxXx", "xxXxxXxxxxXxxXxx"] }, open: { p: ["..o.......o.....", "..o...o...o....."] }, ride: { p: ["..x...x...x...x."] },
           clap: { p: ["............x..."], v: "snare" }, perc: { p: ["...x..x....x.x..", "...x..x....x.x.x", "..x..x.x...x..x."], v: "tribal", alt: 1, n: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0] },
           perc2: { p: ["x..x..x..x..x..x"], v: "tick" }, synth: { p: ["x...............", "x.......x.......", "x.....x........."], v: "wire" }, vox: { p: ["........x......."], v: "whisper", on: "00000001" } } },
    hypnotic: { // Phil Berg type hypnotic loop groove: loops that mute and return, one slow guiding tension, a sci-fi texture underneath
      swing: 0.54, bars: [16, 16, 32, 16, 32, 16], riser: 8, mute: ["perc", "perc2", "hat", "ride"],
      kit: { kStart: 200, kSnap: 0.004, kBody: 0.015, kHold: 0.03, kTail: 0.055, kStages: [["t", 1.6]], kClick: 0.3, kLv: 0.88,
        rumLen: 2, rumDrive: 2.5, rumLp: 110, rum: 0.28, rumRel: 0.3, hatTone: 7500, hatDec: 0.007, openDec: 0.04, hatLv: 0.85, rideLv: 0.5, rideTail: 0.06,
        shakLv: 0.5, clapLv: 0.8, crush: 16, wide: 0.9, trim: 2, revSend: 0.3, revLen: 2.6, echoFb: 0.5 },
      sec: { intro: ["kick", "hat", "perc", "tex"], build: ["kick", "rumble", "hat", "open", "perc", "perc2", "ride", "tex"],
             main: ["kick", "rumble", "hat", "open", "perc", "perc2", "ride", "clap", "tex", "synth"], break: ["kick", "perc", "tex", "synth", "ride"],
             drop: ["kick", "rumble", "hat", "open", "perc", "perc2", "ride", "clap", "tex", "synth"], outro: ["kick", "rumble", "hat", "perc"] },
      L: { kick: { p: ["X...X...X...X..."] }, hat: { p: ["gxgxgxgxgxgxgxgx"], sw: 1 }, open: { p: ["..o...o...o...o."] }, ride: { p: ["x.x.x.x.x.x.x.x."] },
           clap: { p: ["............x..."], on: "01" }, perc: { p: ["x..g.x..g.x..g..", "x..g..x.g..x.g.."], v: "loopA", sw: 1 }, perc2: { p: ["....x.....x...x.", "..x.....x.x.....", "......x...x.x..."], v: "loopB", alt: 1, sw: 1 },
           tex: { p: ["x..............."], v: "tex", on: "10000000" }, synth: { p: ["......x.........", "......x.......x.", "..x...x........."], v: "texstab", on: "01" } } },
  };
  // Track crate: thirty-two original titles, eight per style; tempos and keys inside each style's range (R45 section 3). pv shifts the pattern
  // variants a track uses, rot rotates its notes, k overrides parts of the style's kit, so tracks of one style are not copies of each other.
  const TRACKS = [
    { id: "t1", title: "Pressure Valve", style: "groove", bpm: 146, key: 9, seed: 11 },
    { id: "t2", title: "Back Room Ritual", style: "groove", bpm: 148, key: 4, seed: 23, pv: 1, rot: 4 },
    { id: "t9", title: "Sweat Lodge Loop", style: "groove", bpm: 147, key: 2, seed: 83, pv: 2, rot: 8, k: { kStart: 245, rum: 0.32, hatDec: 0.009 } },
    { id: "t10", title: "Copper Shuffle", style: "groove", bpm: 145, key: 7, seed: 97, pv: 2, rot: 12, swing: 0.58, k: { shakLv: 1.1, rideLv: 1.3 } },
    { id: "t17", title: "Tin Roof Tribal", style: "groove", bpm: 147, key: 11, seed: 157, pv: 1, rot: 6, k: { kStart: 235, clapLv: 1.2 } },
    { id: "t18", title: "Dust Machine", style: "groove", bpm: 148, key: 5, seed: 163, pv: 0, rot: 10, swing: 0.56, k: { wide: 0.9, hatDec: 0.006 } },
    { id: "t25", title: "Brass Knuckle Swing", style: "groove", bpm: 146, key: 1, seed: 197, pv: 1, rot: 14, swing: 0.58, k: { rideLv: 1.2, kStart: 225 } },
    { id: "t26", title: "Factory Bongo", style: "groove", bpm: 145, key: 10, seed: 199, pv: 2, rot: 2, k: { shakLv: 1, clapLv: 1.1 } },
    { id: "t3", title: "Siren Cell", style: "rave", bpm: 142, key: 7, seed: 37 },
    { id: "t4", title: "Night Shift Signal", style: "rave", bpm: 144, key: 2, seed: 41, pv: 1, rot: 4 },
    { id: "t11", title: "Pirate Frequency", style: "rave", bpm: 143, key: 0, seed: 101, pv: 2, rot: 8, k: { echoFb: 0.45, rum: 0.16 } },
    { id: "t12", title: "Strobe Ritual", style: "rave", bpm: 145, key: 6, seed: 113, pv: 1, rot: 10, k: { kStart: 290, brkLv: 2 } },
    { id: "t19", title: "Hoover Season", style: "rave", bpm: 144, key: 9, seed: 167, pv: 2, rot: 2, k: { echoFb: 0.5 } },
    { id: "t20", title: "Last Train Rave", style: "rave", bpm: 145, key: 4, seed: 173, pv: 0, rot: 6, k: { brkLv: 2.2, kStart: 280 } },
    { id: "t27", title: "Warehouse Sirens", style: "rave", bpm: 143, key: 11, seed: 211, pv: 1, rot: 12, k: { echoFb: 0.45, kStart: 270 } },
    { id: "t28", title: "Bleep Assembly", style: "rave", bpm: 142, key: 3, seed: 223, pv: 2, rot: 7, k: { brkLv: 1.8 } },
    { id: "t5", title: "Concrete Mass", style: "raw", bpm: 145, key: 5, seed: 53 },
    { id: "t6", title: "Iron Lung", style: "raw", bpm: 147, key: 0, seed: 61, pv: 1, rot: 3 },
    { id: "t13", title: "Pressure Chamber", style: "raw", bpm: 146, key: 10, seed: 127, pv: 2, rot: 6, k: { kStart: 330, rumLen: 5, wireLv: 3.8 } },
    { id: "t14", title: "Black Asphalt", style: "raw", bpm: 148, key: 8, seed: 131, pv: 1, rot: 9, k: { tickLv: 3, tomLv: 2.1 } },
    { id: "t21", title: "Undercroft", style: "raw", bpm: 148, key: 2, seed: 179, pv: 0, rot: 5, k: { rumLen: 4, tickLv: 2.6 } },
    { id: "t22", title: "Static Pulse", style: "raw", bpm: 146, key: 7, seed: 181, pv: 2, rot: 1, k: { kStart: 310, wireLv: 2.6, pres: 10 } },
    { id: "t29", title: "Ground Zero Hum", style: "raw", bpm: 147, key: 4, seed: 227, pv: 1, rot: 11, k: { rumLen: 5, tomLv: 2 } },
    { id: "t30", title: "Rivet Gun", style: "raw", bpm: 145, key: 9, seed: 229, pv: 0, rot: 13, k: { tickLv: 2.8, kStart: 320 } },
    { id: "t7", title: "Slow Orbit", style: "hypnotic", bpm: 140, key: 11, seed: 67 },
    { id: "t8", title: "Glass Corridor", style: "hypnotic", bpm: 142, key: 9, seed: 79, pv: 1, rot: 5 },
    { id: "t15", title: "Deep Field", style: "hypnotic", bpm: 141, key: 1, seed: 137, pv: 2, rot: 7, k: { echoFb: 0.58, rum: 0.22 } },
    { id: "t16", title: "Night Swim", style: "hypnotic", bpm: 143, key: 3, seed: 149, pv: 1, rot: 11, swing: 0.55, k: { wide: 1, rideLv: 0.7 } },
    { id: "t23", title: "Long Exposure", style: "hypnotic", bpm: 139, key: 4, seed: 191, pv: 0, rot: 3, k: { echoFb: 0.55 } },
    { id: "t24", title: "Tidal Lock", style: "hypnotic", bpm: 142, key: 6, seed: 193, pv: 2, rot: 9, swing: 0.53, k: { rideLv: 0.6 } },
    { id: "t31", title: "Satellite Drift", style: "hypnotic", bpm: 141, key: 0, seed: 233, pv: 1, rot: 1, k: { echoFb: 0.6 } },
    { id: "t32", title: "Quiet Engine", style: "hypnotic", bpm: 143, key: 8, seed: 239, pv: 0, rot: 14, swing: 0.55, k: { wide: 0.95 } },
  ];
  const totalBars = (st) => st.bars.reduce((a, b) => a + b, 0);
  const secStart = (st) => st.bars.reduce((a, b, i) => (a.push(i ? a[i - 1] + st.bars[i - 1] : 0), a), []);
  function sectionAt(st, bar) { let b = 0; for (let i = 0; i < SECS.length; i++) { if (bar < b + st.bars[i]) return { s: SECS[i], i, bars: st.bars[i], start: b, k: bar - b }; b += st.bars[i]; } return { s: "outro", i: 5, bars: st.bars[5], start: b - st.bars[5], k: 0 }; }

  // What plays on one 16th of a track: deterministic from (track, step), so the waveform can be drawn before it plays.
  const VEL = [0, 0.85, 1, 0.75, 0.35]; // . x X o g
  function events(tr, step) {
    const st = STYLES[tr.style], total = totalBars(st), bar = Math.floor(step / 16) % total, s16 = step % 16, sec = sectionAt(st, bar), out = [];
    const phrase = Math.floor(sec.k / 8), lastBar = sec.k % 8 === 7, beforeTurn = (sec.k + 1) % 16 === 0;
    if (sec.s === "break" && sec.k === sec.bars - 1 && s16 >= 12) return out; // the last beat before the drop is silent
    const muted = st.mute && ["main", "drop"].includes(sec.s) && phrase > 0 ? st.mute[Math.floor(hash(tr.seed, bar >> 3) * st.mute.length)] : null; // loops mute and return
    for (const lane of sec.s ? st.sec[sec.s] : []) {
      const L = st.L[lane]; if (!L || lane === muted) continue;
      if (L.on && L.on[bar % L.on.length] !== "1") continue;
      if (L.blk && hash(tr.seed, Math.floor(bar / L.blk), 3) < 0.4) continue;
      if (lane === "kick" && beforeTurn && s16 >= 12 && sec.s !== "break") continue; // the kick drops for one beat before each 16-bar turn
      if (sec.s === "intro" && lane === "hat" && sec.k < 8 && s16 % 4 !== 2) continue; // the intro opens with off-beat hats only
      const pat = lane === "kick" && lastBar && L.fill ? L.fill : L.p[((L.alt ? bar : sec.i > 2 ? 1 : 0) + (tr.pv || 0)) % L.p.length];
      let c = P(pat)[s16];
      if ((lane === "perc" || lane === "perc2") && lastBar && s16 >= 12 && sec.s !== "intro" && !c && hash(tr.seed, bar, s16) < 0.5) c = 1; // fills into each phrase
      if (!c) continue;
      out.push({ lane, c, v: VEL[c], n: L.n ? L.n[(s16 + (tr.rot || 0)) % 16] : 0, slide: L.slide ? L.slide[s16] : 0, sw: !!L.sw || (lane === "hat" && c === 4) });
    }
    const rs = st.riser || 0;
    if (sec.s === "break" && sec.k >= sec.bars - rs) { const k = (sec.k - (sec.bars - rs)) * 16 + s16, n = rs * 16, every = k < n / 2 ? 4 : k < (n * 3) / 4 ? 2 : 1; if (k % every === 0) out.push({ lane: "roll", v: 0.25 + 0.7 * (k / n) }); }
    if (sec.s === "break" && sec.k === sec.bars - rs && s16 === 0) out.push({ lane: "riser", v: 1, dur: rs * 16 });
    if (sec.s === "drop" && sec.k === 0 && s16 === 0) out.push({ lane: "impact", v: 1 });
    if (s16 === 0 && sec.k % 16 === 0 && sec.k > 0 && ["main", "drop"].includes(sec.s)) out.push({ lane: "crash", v: 0.7 });
    return out;
  }
  // Rough band energies per 16th (and four sub-steps) for the waveform display: low = kick/rumble/bass, mid = claps/perc/synths, high = hats/ride/shaker.
  function trackMap(tr) {
    const st = STYLES[tr.style], total = totalBars(st), n = total * 16, low = new Float32Array(n * 4), mid = new Float32Array(n * 4), high = new Float32Array(n * 4), K = st.kit;
    for (let s = 0; s < n; s++) {
      let lo = 0, mi = 0, hi = 0, tail = 0;
      for (const e of events(tr, s)) {
        const v = e.v;
        if (e.lane === "kick") { lo = Math.max(lo, 0.95 * v); tail = K.rum * 0.8; }
        else if (e.lane === "bass" || e.lane === "impact") lo = Math.max(lo, 0.55);
        else if (["clap", "perc", "perc2", "roll", "vox"].includes(e.lane)) mi = Math.max(mi, 0.55 * v);
        else if (["synth", "stab", "hoover", "tex"].includes(e.lane)) mi = Math.max(mi, 0.7);
        else if (e.lane !== "riser") hi = Math.max(hi, (e.lane === "open" || e.lane === "ride" || e.lane === "crash" ? 0.75 : 0.5) * v);
      }
      for (let q = 0; q < 4; q++) { const i = s * 4 + q; low[i] = Math.max(lo * Math.exp(-q * 0.9), tail * 0.35 * (q / 3)); mid[i] = mi * Math.exp(-q * 0.6); high[i] = hi * Math.exp(-q * 1.2); }
    }
    const ss = secStart(st), a = (ss[3] + st.bars[3] - (st.riser || 0)) * 64, z = (ss[3] + st.bars[3]) * 64 - 16; for (let i = a; i < z; i++) high[i] = Math.max(high[i], 0.8 * (i - a) / (z - a));
    return { low, mid, high, total, starts: ss, bars: st.bars };
  }

  // ------------------------------------------------------------------ the audio graph
  let ctx = null, M = null, offline = false;
  const gainN = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const filt = (type, f, q = 0.707) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const shaper = (curve, os = "none") => { const n = ctx.createWaveShaper(); n.curve = curve; n.oversample = os; return n; }; // per-hit shapers: no oversampling (ADR-109 performance)
  const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; };
  const g0 = () => gainN(0);
  const panner = (v) => { if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = v; return p; } return ctx.createGain(); };
  function impulse(sec, channels, bright, dark, pre = 0.012) { // decaying decorrelated noise with a closing damping low-pass
    const sr = ctx.sampleRate, len = Math.floor(sr * sec), b = ctx.createBuffer(channels, len, sr), p0 = Math.floor(sr * pre);
    for (let c = 0; c < channels; c++) { const d = b.getChannelData(c); let y = 0;
      for (let i = p0; i < len; i++) { const t = (i - p0) / (len - p0), fc = bright * (dark / bright) ** t, a = 1 - Math.exp((-2 * Math.PI * fc) / sr); y += a * ((Math.random() * 2 - 1) - y); d[i] = y * Math.exp(-6.9 * t); } }
    return b;
  }
  function metal(freqs, sec, noiseMix, ring) { // 6-bit square-cluster cymbal source, read from random offsets
    const sr = ctx.sampleRate, len = Math.floor(sr * sec), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    const sq = (fs) => { const ph = fs.map(() => Math.random()); return () => { let s = 0; for (let k = 0; k < fs.length; k++) { ph[k] = (ph[k] + fs[k] / sr) % 1; s += ph[k] < 0.5 ? 1 : -1; } return s / fs.length; }; };
    const a = sq(freqs), r = ring ? sq(ring) : null;
    for (let i = 0; i < len; i++) { const v = (r ? a() * r() * 2 : a()) * (1 - noiseMix) + (Math.random() * 2 - 1) * noiseMix; d[i] = Math.round(v * 31) / 31; }
    return b;
  }
  function shared(c) { // sources shared by both decks
    const sr = c.sampleRate, nb = c.createBuffer(1, sr * 3, sr), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    return { noise: nb, hat: metal([205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 1.6), 2, 0.12), hatN: metal([205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 1.6), 2, 0.3),
             ride: metal([1170, 1385, 1605, 1880, 2210, 2655], 3, 0.15, [312, 437, 589, 731, 1013]) };
  }

  // ------------------------------------------------------------------ a deck: transport, its own graph and voices
  class Deck {
    constructor(id, out, SH) {
      this.id = id; this.SH = SH; this.track = null; this.playing = false; this.step = 0; this.nextT = 0; this.pitch = 0;
      this.loop = null; this.pendingJump = null; this.anchors = []; this.sync = false; this.lastOpen = null;
      const o = (this.out = gainN(1)); o.connect(out);
      // kick: its own bus, a dip at 135 Hz to leave room for the rumble (R45: notch near 135 Hz), high-passed under the audible sub
      this.kbus = gainN(1); const kDip = filt("peaking", 135, 1.4); kDip.gain.value = -3;
      this.kbus.connect(kDip).connect(filt("highpass", 28)).connect(o);
      // low end: rumble = the kick into a dark mono reverb, then drive, then the low-pass (R45 2: reverb -> amp -> LPF), pumped by the kick
      this.bass = gainN(1); this.bassDuck = gainN(1); this.bass.connect(filt("highpass", 34)).connect(this.bassDuck).connect(o);
      this.rumIn = gainN(0); this.rumRev = ctx.createConvolver(); this.rumSh = ctx.createWaveShaper(); this.rumSh.oversample = "2x"; this.rumLp = filt("lowpass", 120, 0.9); this.rumDuck = gainN(1);
      this.rumIn.connect(this.rumRev).connect(this.rumSh).connect(this.rumLp).connect(filt("lowpass", 300, 0.5)).connect(filt("highpass", 30)).connect(this.rumDuck).connect(gainN(0.32)).connect(this.bass);
      // mid bass (hard groove): its own path, ducked by the kick
      this.mbass = gainN(1); this.mbDuck = gainN(1); this.mbass.connect(filt("highpass", 45)).connect(this.mbDuck).connect(o);
      // drums above the low end: presence, glue, a little ducking; claps and percussion through a crusher
      this.drums = gainN(1); const pres = (this.pres = filt("peaking", 3200, 0.8)); pres.gain.value = 4; const air = filt("highshelf", 8000, 0.7); air.gain.value = 3;
      const glue = ctx.createDynamicsCompressor(); glue.threshold.value = -18; glue.knee.value = 8; glue.ratio.value = 3; glue.attack.value = 0.005; glue.release.value = 0.1;
      this.topDuck = gainN(1); this.trackHp = filt("highpass", 20, 0.8);
      this.drums.connect(pres).connect(air).connect(glue).connect(this.topDuck).connect(this.trackHp).connect(o);
      this.lofi = gainN(1); this.crush = ctx.createWaveShaper(); this.lofi.connect(this.crush).connect(this.drums);
      // shared filter buses: linear filters after the per-hit envelope sound the same as one per hit, at a fraction of the cost
      const pk = (f, q, g) => { const n = filt("peaking", f, q); n.gain.value = g; return n; };
      this.hatC = filt("highpass", 8000); this.hatC.connect(pk(9500, 1.2, 3)).connect(this.drums);
      this.hatO = filt("highpass", 6500); this.hatO.connect(pk(9500, 1.2, 3)).connect(this.drums);
      this.rideBus = filt("highpass", 2600); this.rideBus.connect(pk(5200, 0.8, 4)).connect(panner(-0.3)).connect(this.drums);
      this.shakBus = filt("bandpass", 7500, 1.2); this.shakBus.connect(panner(0.4)).connect(this.drums);
      this.clapBus = filt("bandpass", 1200, 1.5); this.clapBus.connect(filt("highpass", 650)).connect(this.lofi);
      this.clickBus = filt("highpass", 2500); this.clickBus.connect(this.kbus);
      this.sends = new Map();
      // synths: the arrangement's filter, ducked by the kick
      this.synth = gainN(1); this.synLp = filt("lowpass", 12000, 0.8); this.synDuck = gainN(1); this.synth.connect(this.synLp).connect(this.synDuck).connect(this.trackHp);
      // the deck's own reverb, short room and dotted-eighth ping-pong echo
      this.fxDuck = gainN(1); this.fxDuck.connect(this.trackHp);
      this.revIn = gainN(1); this.rev = ctx.createConvolver(); this.revIn.connect(filt("highpass", 300)).connect(this.rev).connect(gainN(0.8)).connect(this.fxDuck);
      this.room = gainN(1); const rr = ctx.createConvolver(); rr.buffer = impulse(0.3, 2, 9000, 2500); this.room.connect(filt("highpass", 250)).connect(rr).connect(gainN(1.6)).connect(this.fxDuck);
      this.dIn = gainN(1); this.dL = ctx.createDelay(2); this.dR = ctx.createDelay(2); this.fb = gainN(0.4); const dLp = filt("lowpass", 3000, 0.5);
      this.dIn.connect(filt("highpass", 300)).connect(this.dL); this.dL.connect(dLp).connect(this.dR); this.dR.connect(this.fb).connect(this.dL);
      this.dL.connect(panner(-0.7)).connect(this.fxDuck); this.dR.connect(panner(0.7)).connect(this.fxDuck);
      // acid: one persistent mono voice (saw, two resonant low-passes, accent, glides, drive after the filter, HPF 150 Hz: R45 3b)
      this.aOsc = null; // built by setAcid() only when the loaded track uses it
    }
    setAcid(on) {
      if (on && !this.aOsc) {
        this.aOsc = osc("sawtooth", 110); this.aF1 = filt("lowpass", 400, 12); this.aF2 = filt("lowpass", 400, 0); this.aVca = g0();
        this.aOsc.connect(this.aF1).connect(this.aF2).connect(this.aVca).connect(gainN(3)).connect(shaper(hardCurve(1.5, 0.1), "2x")).connect(filt("highpass", 150)).connect(gainN(0.11)).connect(this.synth);
        this.aOsc.start();
      } else if (!on && this.aOsc) { this.aOsc.stop(); this.aOsc.disconnect(); this.aOsc = null; }
    }
    load(tr) {
      const st = STYLES[tr.style], K = { ...st.kit, ...(tr.k || {}) };
      this.track = tr; this.style = st; this.K = K; this.swing = tr.swing ?? st.swing; this.base = tr.bpm; this.total = totalBars(st); this.starts = secStart(st);
      this.rumRev.buffer = impulse(K.rumLen, 1, 420, 70, 0.004); this.rev.buffer = impulse(K.revLen, 2, 5000, 900);
      this.rumLp.frequency.value = K.rumLp; this.rumSh.curve = tanhCurve(K.rumDrive); this.crush.curve = crushCurve(K.crush);
      this.hatC.frequency.value = K.hatTone; this.hatO.frequency.value = K.hatTone - 1500;
      this.setAcid(st.L.synth?.v === "acid");
      this.pres.gain.value = K.pres || 4; this.fb.gain.value = K.echoFb; this.out.gain.value = 10 ** ((K.trim - 2) / 20);
      this.kCurves = K.kStages.map(([type, k]) => [type === "h" ? hardCurve(1, 0) : tanhCurve(k), type === "h" ? k : 1]);
      this.step = 0; this.loop = null; this.pendingJump = null; this.anchors = [];
      const r = 2 ** ((tr.key - 9) / 12); this.A1 = 55 * r; this.A2 = 110 * r; this.A3 = 220 * r;
      let best = 0; for (const iv of [0, 5, 7]) for (const oc of [0.25, 0.5, 1, 2]) { const f = this.A1 * 2 ** (iv / 12) * oc; if (f >= 46 && f <= 58.5 && (!best || iv === 0)) best = f; }
      this.kHz = best || 52; // tuned to the root, else the fourth or fifth, inside 46-58 Hz (R45 2: 49-55 Hz, tuned to the key); every key has one
      this.setTempoFx(true);
    }
    get bpm() { return this.base * (1 + this.pitch); }
    sd() { return 60 / this.bpm / 4; }
    setTempoFx(now) { const d = this.sd() * 3; for (const n of [this.dL, this.dR]) { if (now || !ctx) n.delayTime.value = d; else n.delayTime.setTargetAtTime(d, ctx.currentTime, 0.05); } }
    posAt(t) { let a = null; for (const x of this.anchors) { if (x.t <= t) a = x; else break; } if (!a) a = this.anchors[0]; if (!a) return this.step; return a.step + (t - a.t) / this.sd(); }
    // ---------------------------------------------------------------- scheduling one 16th
    advance() {
      const tr = this.track, sd = this.sd(), st = this.step, t = this.nextT, tSw = t + (st % 2 === 1 ? (this.swing - 0.5) * 2 * sd : 0);
      if (!offline) { this.anchors.push({ step: st, t }); if (this.anchors.length > 24) this.anchors.shift(); }
      const bar = Math.floor(st / 16) % this.total;
      if (st % 16 === 0) this.automate(sectionAt(this.style, bar), t, bar);
      for (const e of events(tr, st)) this.play(e, e.sw ? tSw : t, st % 16);
      let next = st + 1; // loops, quantised jumps, and the wrap at the end (the outro runs into the main section again)
      if (this.loop && next >= this.loop.end) next = this.loop.start;
      if (this.pendingJump != null && next % 16 === 0) { next = this.pendingJump; this.pendingJump = null; }
      if (next >= this.total * 16) next = this.starts[2] * 16;
      this.step = next; this.nextT += sd;
    }
    automate(sec, t, bar) { // per bar: the intro's high-pass, the break's synth filter, the rumble by section, the hypnotic "guiding tension"
      const K = this.K, br = sec.s === "break", hp = sec.s === "intro" ? 160 * (1 - sec.k / sec.bars) + 20 : 20;
      this.trackHp.frequency.setTargetAtTime(hp, t, 0.3);
      let lp = br ? 700 * 2 ** ((sec.k / sec.bars) * 4) : sec.s === "intro" ? 3000 : 12000;
      if (this.track.style === "hypnotic") lp = Math.min(lp, 900 * 2 ** (2.6 * (0.5 - 0.5 * Math.cos((2 * Math.PI * bar) / 64)))); // one slow sweep every 64 bars
      this.synLp.frequency.setTargetAtTime(lp, t, br ? 0.8 : 0.6);
      this.rumIn.gain.setTargetAtTime(this.style.sec[sec.s].includes("rumble") ? K.rum : 0, t, 0.02);
    }
    play(e, t, s16) {
      const v = e.v * (0.93 + Math.random() * 0.14), acc = e.c === 2;
      switch (e.lane) {
        case "kick": return this.kick(t, acc);
        case "bass": return this.midBass(t, v, e.n);
        case "hat": return this.hat(t, v * (s16 % 2 ? 0.8 : 1), false);
        case "open": return this.hat(t, v, true);
        case "ride": return this.ride(t, v);
        case "shaker": return this.shaker(t, v);
        case "clap": return this.style.L.clap.v === "snare" ? (this.snare(t, v), this.clap(t, v * 0.3)) : (this.clap(t, v), acc && this.clap(t + 0.012, v * 0.6, 3, 1)); // X = a second, looser clap layered
        case "perc": case "perc2": return this.perc(this.style.L[e.lane].v, t, v, e.n, e.c);
        case "synth": case "stab": case "hoover": case "tex": case "vox": return this.synthVoice(this.style.L[e.lane].v, t, v, e.n, e.slide, s16, acc);
        case "roll": return this.clap(t, e.v, 2);
        case "riser": return this.riser(t, e.dur * this.sd());
        case "impact": return (this.subDrop(t), this.crash(t, 1.1));
        case "crash": return this.crash(t, e.v);
      }
    }
    duck(node, t, depth, hold, rel) { const p = node.gain; holdAt(p, t); p.setTargetAtTime(1 - depth, t, 0.002); p.setTargetAtTime(1, t + hold, rel); }
    send(from, to, v) { // one shared send gain per (bus, level), reused by every hit
      let m = this.sends.get(to); if (!m) this.sends.set(to, (m = new Map()));
      const k = Math.round(v * 100); let g = m.get(k); if (!g) { g = gainN(k / 100); g.connect(to); m.set(k, g); } from.connect(g);
    }
    src(buf, t, dur, off = Math.random() * 0.4) { const s = ctx.createBufferSource(); s.buffer = buf; s.start(t, off); s.stop(t + dur); return s; }
    // ---------------------------------------------------------------- drums
    kick(t, acc) { // sine with a fast drop to the tuned fundamental (10-20 ms, R45 2), the style's drive stages, a separate click
      const K = this.K, f = this.kHz, o = osc("sine", K.kStart), vca = g0(), out = gainN(0.38 * (K.kLv || 1));
      o.frequency.setValueAtTime(K.kStart, t); o.frequency.setTargetAtTime(f * 1.8, t, K.kSnap); o.frequency.setTargetAtTime(f, t + 0.006, K.kBody); o.frequency.setTargetAtTime(f * 0.95, t + 0.15, 0.3);
      const lv = acc ? 1 : 0.94;
      vca.gain.setValueAtTime(0, t); vca.gain.linearRampToValueAtTime(lv, t + 0.0012); vca.gain.setValueAtTime(lv, t + K.kHold); vca.gain.setTargetAtTime(0, t + K.kHold, K.kTail);
      let node = o.connect(vca);
      this.kCurves.forEach(([curve, g], i) => { const sh = ctx.createWaveShaper(); sh.curve = curve; sh.oversample = i === this.kCurves.length - 1 ? "2x" : "none"; node = node.connect(gainN(g)).connect(sh); }); // only the last stage oversamples
      node.connect(out).connect(this.kbus); o.start(t); o.stop(t + K.kHold + K.kTail * 8);
      const n = this.src(this.SH.noise, t, 0.03), ng = g0(); // the transient survives the drive (R45 3c)
      ng.gain.setValueAtTime(K.kClick, t); ng.gain.setTargetAtTime(0, t + 0.0005, 0.0025); n.connect(ng).connect(this.clickBus);
      this.send(vca, this.rumIn, 1);
      const b = 60 / this.bpm;
      this.duck(this.bassDuck, t, 0.9, 0.02, b * 0.08); this.duck(this.mbDuck, t, 0.6, 0.02, b * 0.06); // mid bass ducked about 8 dB (R45 3a)
      this.duck(this.rumDuck, t, 0.99, 0.04, b * K.rumRel); this.duck(this.synDuck, t, 0.4, 0.01, 0.08);
      this.duck(this.fxDuck, t, 0.6, 0.02, 0.1); this.duck(this.topDuck, t, 0.15, 0, 0.04);
    }
    hat(t, vel, open) {
      const K = this.K, env = g0(), wide = K.wide, buf = K.hatNoise ? this.SH.hatN : this.SH.hat;
      const tau = open ? K.openDec : K.hatDec, lv = (open ? 0.55 : 1.1) * vel * K.hatLv / (1 + wide * 0.4);
      for (const side of [-1, 1]) { const s = this.src(buf, t, open ? 0.9 : 0.2); s.connect(panner(clamp(side * 0.55 * wide + (open ? -0.1 : 0.15), -1, 1))).connect(env); }
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(lv, t + 0.001); env.gain.setTargetAtTime(0, t + 0.002, tau);
      env.connect(open ? this.hatO : this.hatC); this.send(env, this.room, this.track.style === "raw" ? 0.1 : 0.25); // raw: nearly dry hats (R45 3c)
      if (this.lastOpen && this.lastOpen.until > t) { const p = this.lastOpen.env.gain; holdAt(p, t); p.setTargetAtTime(0, t, 0.006); }
      if (open) this.lastOpen = { env, until: t + tau * 8 };
    }
    ride(t, vel) { // ride ducked under the kick in hard groove: it sits on the quarters, so its attack is softened there
      const K = this.K, s = this.src(this.SH.ride, t, 1.4, Math.random() * 0.8), env = g0();
      const lv = 0.45 * vel * K.rideLv;
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(lv, t + 0.0015); env.gain.setTargetAtTime(lv * 0.4, t + 0.003, 0.012); env.gain.setTargetAtTime(0, t + 0.03, K.rideTail);
      s.connect(env).connect(this.rideBus); this.send(env, this.room, 0.25);
    }
    shaker(t, vel) {
      const s = this.src(this.SH.noise, t, 0.12, Math.random() * 2), env = g0();
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.4 * vel * this.K.shakLv, t + 0.006); env.gain.setTargetAtTime(0, t + 0.008, 0.016);
      s.connect(env).connect(this.shakBus); this.send(env, this.room, 0.35);
    }
    clap(t, vel, bursts = 4, side2 = 0) {
      const wide = this.K.wide, env = g0(), lv = 1.4 * vel * this.K.clapLv / (1 + wide * 0.4);
      for (const side of [-1, 1]) { const s = this.src(this.SH.noise, t, 0.6, Math.random() * 2); s.connect(panner(side * 0.6 * wide)).connect(env); }
      env.gain.setValueAtTime(0, t);
      for (let k = 0; k < bursts; k++) { const tk = t + k * 0.0105, last = k === bursts - 1; env.gain.setValueAtTime(lv * (last ? 1 : 0.8), tk); env.gain.setTargetAtTime(last ? 0 : lv * 0.12, tk + 0.0008, last ? 0.07 : 0.0032); }
      if (side2) env.connect(filt("bandpass", 1500, 1.5)).connect(filt("highpass", 650)).connect(this.lofi); else env.connect(this.clapBus); // the looser second clap sits a little higher
      this.send(env, this.revIn, this.K.revSend); this.send(env, this.room, 0.6);
    }
    snare(t, vel) { // crushed noise snare (raw)
      const o = osc("triangle", 240), oe = g0(), s = this.src(this.SH.noise, t, 0.5), bp = filt("bandpass", 2400, 0.7), hp = filt("highpass", 500), ne = g0();
      o.frequency.setTargetAtTime(180, t, 0.012);
      oe.gain.setValueAtTime(0, t); oe.gain.linearRampToValueAtTime(0.4 * vel, t + 0.001); oe.gain.setTargetAtTime(0, t + 0.004, 0.035);
      ne.gain.setValueAtTime(0, t); ne.gain.linearRampToValueAtTime(0.75 * vel, t + 0.001); ne.gain.setTargetAtTime(0, t + 0.004, 0.05);
      o.connect(oe).connect(this.lofi); s.connect(bp).connect(hp).connect(ne).connect(this.lofi); o.start(t); o.stop(t + 0.4);
      this.send(ne, this.revIn, this.K.revSend + 0.1); this.send(ne, this.room, 0.8);
    }
    perc(type, t, vel, semis, c) {
      if (type === "conga") return this.conga(t, vel, this.A2 * 2 ** (semis / 12) * 2, clamp(-0.5 + semis / 14, -0.6, 0.6));
      if (type === "loopA") return c === 4 ? this.rim(t, vel * 2) : this.conga(t, vel, 220 * 2 ** ((this.track.key % 5) / 12), -0.35); // rim click and a 220-330 Hz conga (R45 3d)
      if (type === "loopB") return this.conga(t, vel * 0.9, 330 * 2 ** ((this.track.key % 5) / 12), 0.45);
      if (type === "tom") return this.tom(t, vel, this.A2 * 2 ** (semis / 12), 1.8, 0.09, -0.25);
      if (type === "tribal") return this.tom(t, vel * (this.K.tomLv || 1), semis ? 82 : 110, 2, 0.04, semis ? 0.55 : -0.55); // low/mid tom pair, an octave drop in about 40 ms (R45 3c)
      if (type === "tick") return this.tick(t, vel);
      if (type === "brk") return this.breakHit(t, vel, c);
    }
    conga(t, vel, f, pan) { // sine with a fast pitch drop and a slap of band-passed noise
      const o = osc("sine", f * 1.35), env = g0(), p = panner(pan);
      o.frequency.setTargetAtTime(f, t, 0.008);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.3 * vel, t + 0.002); env.gain.setTargetAtTime(0, t + 0.008, 0.035);
      const n = this.src(this.SH.noise, t, 0.05), nb = filt("bandpass", 2200, 2), ng = g0(); ng.gain.setValueAtTime(0.12 * vel, t); ng.gain.setTargetAtTime(0, t + 0.001, 0.006);
      o.connect(env).connect(p).connect(this.drums); n.connect(nb).connect(ng).connect(p); o.start(t); o.stop(t + 0.4);
      this.send(env, this.room, 0.45); this.send(env, this.dIn, 0.06);
    }
    rim(t, vel) { // 1.6-2 kHz band-passed click, about 15 ms
      const env = g0(), bp = filt("bandpass", 1800, 3), out = panner(0.35), o = osc("triangle", 1750), o2 = osc("square", 480);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.16 * vel, t + 0.0006); env.gain.setTargetAtTime(0, t + 0.001, 0.0035);
      o.connect(bp); o2.connect(bp); bp.connect(env).connect(out).connect(this.drums); for (const x of [o, o2]) { x.start(t); x.stop(t + 0.06); }
      this.send(env, this.dIn, 0.18); this.send(env, this.room, 0.4);
    }
    tom(t, vel, f, drop, dec, pan) {
      const o = osc("sine", f * drop), env = g0(), sh = shaper(tanhCurve(2.2));
      o.frequency.setTargetAtTime(f, t, 0.013);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.32 * vel, t + 0.002); env.gain.setTargetAtTime(0, t + 0.01, dec);
      o.connect(env).connect(sh).connect(filt("highpass", 60)).connect(panner(pan)).connect(this.drums); o.start(t); o.stop(t + 0.7);
      this.send(env, this.room, 0.6); this.send(env, this.revIn, 0.2);
    }
    tick(t, vel) { // the metal tick: FM at an inharmonic ratio, short, crushed
      const f = 2900, car = osc("square", f), mod = osc("sine", f * 1.414), idx = g0(), env = g0();
      idx.gain.setValueAtTime(f * 2, t); idx.gain.setTargetAtTime(f * 0.3, t, 0.01); mod.connect(idx).connect(car.frequency);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.06 * vel * (this.K.tickLv || 1), t + 0.0006); env.gain.setTargetAtTime(0, t + 0.002, 0.008);
      car.connect(filt("highpass", 1500)).connect(env).connect(panner(this.step % 2 ? 0.6 : -0.6)).connect(this.lofi); this.send(env, this.room, 0.5); for (const x of [car, mod]) { x.start(t); x.stop(t + 0.12); }
      this.send(env, this.dIn, 0.1);
    }
    breakHit(t, vel, c) { // the synthesised break layer: noise snares on the accents (70-120 ms), short ghosts, high-passed at 150 Hz (R45 3b)
      const ghost = c === 4, s = this.src(this.SH.noise, t, 0.3, Math.random() * 2), bp = filt("bandpass", ghost ? 1700 : 2300, 0.9), env = g0(); vel *= this.K.brkLv || 1;
      const o = osc("triangle", ghost ? 160 : 210), oe = g0(); o.frequency.setTargetAtTime(ghost ? 120 : 170, t, 0.01);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime((ghost ? 0.5 : 0.8) * vel, t + 0.001); env.gain.setTargetAtTime(0, t + 0.003, ghost ? 0.008 : 0.022);
      oe.gain.setValueAtTime(0, t); oe.gain.linearRampToValueAtTime(0.55 * vel, t + 0.001); oe.gain.setTargetAtTime(0, t + 0.003, 0.035);
      const hp = filt("highpass", 150); s.connect(bp).connect(env).connect(hp); o.connect(oe).connect(hp); hp.connect(panner(-0.2)).connect(this.lofi); o.start(t); o.stop(t + 0.3);
      if (!ghost) this.send(env, this.room, 0.5);
    }
    // ---------------------------------------------------------------- synths
    synthVoice(type, t, v, semis, slide, s16, acc) {
      switch (type) {
        case "acid": return this.acid(t, v, semis, slide, s16, acc);
        case "stab": return this.stab(t, v);
        case "hoover": return this.hoover(t);
        case "bleep": return this.bleep(t, v, semis);
        case "vox": return this.vox(t, v);
        case "whisper": return this.whisper(t);
        case "wire": return this.wire(t, v);
        case "tex": return this.texture(t, this.sd() * 16 * 8);
        case "texstab": return this.texStab(t, v);
      }
    }
    midBass(t, v, semis) { // hard groove: crunchy mid bass in the kick gaps, root and octave; saw and square, an LPF envelope, soft clip (R45 3a)
      const f = this.A1 * 2 * 2 ** (semis / 12), o = osc("sawtooth", f), o2 = osc("square", f * 1.003), lp = filt("lowpass", 800, 5), env = g0(), sh = shaper(tanhCurve(2.4));
      lp.frequency.setValueAtTime(950, t); lp.frequency.setTargetAtTime(260, t, 0.035);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.085 * v, t + 0.002); env.gain.setTargetAtTime(0, t + this.sd() * 0.5, 0.02);
      o.connect(lp); o2.connect(gainN(0.6)).connect(lp); lp.connect(env).connect(sh).connect(this.mbass); for (const x of [o, o2]) { x.start(t); x.stop(t + this.sd() * 1.5); }
    }
    acid(t, v, semis, slide, s16, acc) {
      const f = this.A2 * 2 ** (semis / 12), fr = this.aOsc.frequency, L = this.style.L.synth, pp = P(L.p[(this.track.pv || 0) % L.p.length]), prev = pp[(s16 + 15) % 16], nx = pp[(s16 + 1) % 16];
      const glide = slide && prev; if (glide) fr.setTargetAtTime(f, t, 0.02); else fr.setValueAtTime(f, t);
      const bar = Math.floor(this.step / 16), base = 300 * 5 ** (0.5 - 0.5 * Math.cos((2 * Math.PI * bar) / 16)), peak = Math.min(9000, base * (acc ? 6 : 3)); // cutoff 300-1500 Hz over 16 bars (R45 3b)
      if (!glide) {
        for (const F of [this.aF1, this.aF2]) { holdAt(F.frequency, t); F.frequency.setValueAtTime(peak, t); F.frequency.setTargetAtTime(base, t + 0.002, acc ? 0.045 : 0.09); }
        this.aF1.Q.setValueAtTime(acc ? 20 : 15, t);
        const g = this.aVca.gain; holdAt(g, t); g.setTargetAtTime(0, t, 0.0015); g.setTargetAtTime(acc ? 1 : 0.62, t + 0.003, 0.002);
      }
      if (!(L.slide[(s16 + 1) % 16] && nx)) this.aVca.gain.setTargetAtTime(0, t + this.sd() * 0.6, 0.01);
    }
    stab(t, v) { // 90s minor stab: 4 notes x 3 saws detuned about 12 cents, LPF 2.5 kHz, 180 ms decay, dotted-eighth echo (R45 3b)
      const env = g0(), lp = filt("lowpass", 2500, 1.5);
      lp.frequency.setValueAtTime(4200, t); lp.frequency.setTargetAtTime(1600, t, 0.06);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.09 * (v >= 1 ? 1.15 : 1), t + 0.003); env.gain.setTargetAtTime(0, t + 0.02, 0.05);
      for (const n of [0, 3, 7, 12]) for (const det of [-12, 0, 12]) { const o = osc("sawtooth", this.A3 * 2 ** (n / 12)); o.detune.value = det + (Math.random() - 0.5) * 3; o.connect(panner(det / 18)).connect(lp); o.start(t); o.stop(t + 0.6); }
      lp.connect(filt("highpass", 150)).connect(env).connect(this.synth);
      this.send(env, this.revIn, 0.45); this.send(env, this.dIn, 0.4); this.send(env, this.room, 0.4);
    }
    hoover(t) { // three saws, two detuned +-40 cents, the third an octave down; an 8-semitone pitch envelope; chorus-like spread (R45 2)
      const dur = this.sd() * 16 * 3.5, env = g0(), lp = filt("lowpass", 3000, 1), f = this.A2 * 2;
      for (const [det, oct, pan] of [[-40, 1, -0.6], [40, 1, 0.6], [0, 0.5, 0]]) {
        const o = osc("sawtooth", f * oct), lfo = osc("sine", 5.5 + Math.random()), la = gainN(f * oct * 0.006);
        o.detune.value = det; o.frequency.setValueAtTime(f * oct * 2 ** (-8 / 12), t); o.frequency.exponentialRampToValueAtTime(f * oct, t + 0.18); o.frequency.setTargetAtTime(f * oct * 0.94, t + dur * 0.7, dur * 0.2);
        lfo.connect(la).connect(o.frequency); o.connect(panner(pan)).connect(lp); for (const x of [o, lfo]) { x.start(t); x.stop(t + dur + 0.1); }
      }
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.05, t + 0.05); env.gain.setValueAtTime(0.05, t + dur * 0.8); env.gain.linearRampToValueAtTime(0, t + dur);
      lp.connect(shaper(tanhCurve(1.5))).connect(env).connect(this.synth); this.send(env, this.revIn, 0.5); this.send(env, this.dIn, 0.2);
    }
    bleep(t, v, semis) { // short syncopated sine/square bleep with a slow filter LFO (R45 3a)
      const f = this.A3 * 2 * 2 ** (semis / 12), o = osc("square", f), o2 = osc("sine", f), lp = filt("lowpass", 1800, 4), env = g0();
      lp.frequency.value = 1200 + 900 * Math.sin((2 * Math.PI * this.step) / 128);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.045 * v, t + 0.002); env.gain.setTargetAtTime(0, t + 0.015, 0.03);
      o.connect(lp); o2.connect(lp); lp.connect(env).connect(panner(0.25)).connect(this.synth); for (const x of [o, o2]) { x.start(t); x.stop(t + 0.3); }
      this.send(env, this.dIn, 0.45); this.send(env, this.room, 0.4);
    }
    vox(t, v) { // a distorted, band-passed vocal-like shout: a buzz through two formants gliding from "e" to "a"
      const f = 160, o = osc("sawtooth", f), n = this.src(this.SH.noise, t, 0.4), env = g0(), f1 = filt("bandpass", 500, 5), f2 = filt("bandpass", 1900, 6), sum = gainN(1);
      o.frequency.setValueAtTime(f * 1.12, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
      f1.frequency.setValueAtTime(450, t); f1.frequency.linearRampToValueAtTime(780, t + 0.1); f2.frequency.setValueAtTime(2100, t); f2.frequency.linearRampToValueAtTime(1250, t + 0.1);
      o.connect(f1); o.connect(f2); n.connect(gainN(0.25)).connect(f2); f1.connect(sum); f2.connect(sum);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.35 * v, t + 0.01); env.gain.setValueAtTime(0.35 * v, t + 0.1); env.gain.setTargetAtTime(0, t + 0.12, 0.04);
      sum.connect(shaper(tanhCurve(3))).connect(filt("bandpass", 1200, 0.7)).connect(env).connect(this.synth); o.start(t); o.stop(t + 0.4);
      this.send(env, this.dIn, 0.5); this.send(env, this.revIn, 0.4);
    }
    whisper(t) { // breathy noise through formants, in the reverb (raw)
      const dur = this.sd() * 6, n = this.src(this.SH.noise, t, dur + 0.1, Math.random() * 2), env = g0(), sum = gainN(1);
      for (const [fq, q] of [[700, 6], [1250, 7], [2600, 8]]) { const b = filt("bandpass", fq, q); n.connect(b).connect(sum); }
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.4, t + dur * 0.3); env.gain.linearRampToValueAtTime(0, t + dur);
      sum.connect(filt("highpass", 400)).connect(env).connect(panner(-0.4)).connect(this.synth); this.send(env, this.revIn, 0.8);
    }
    wire(t, v) { // wiry one-note synth: a saw and a narrow pulse through a resonant LPF with a long decay, driven (R45 3c)
      const f = this.A2, o = osc("sawtooth", f), o2 = osc("square", f * 2.006), lp = filt("lowpass", 800, 14), lp2 = filt("lowpass", 800, 14), env = g0(), mixL = panner(-0.65), mixR = panner(0.65);
      for (const F of [lp, lp2]) { F.frequency.setValueAtTime(3800, t); F.frequency.setTargetAtTime(260, t, 0.16); }
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.06 * v * (this.K.wireLv || 1), t + 0.003); env.gain.setTargetAtTime(0, t + 0.05, 0.22);
      o.connect(lp); o2.connect(gainN(0.6)).connect(lp2); lp.connect(mixL); lp2.connect(mixR); const d = gainN(1); mixL.connect(d); mixR.connect(d); // the two layers split left and right: width in the mids
      d.connect(shaper(tanhCurve(3))).connect(filt("highpass", 120)).connect(env).connect(this.synth); for (const x of [o, o2]) { x.start(t); x.stop(t + 1.4); }
      this.send(env, this.dIn, 0.35); this.send(env, this.revIn, 0.35);
    }
    texture(t, dur) { // sci-fi texture: detuned saws and noise through a band-pass swept by a very slow LFO, into a long echo (R45 3d)
      const env = g0(), bp = filt("bandpass", 700, 3), lfo = osc("sine", 0.05), la = gainN(450), n = ctx.createBufferSource(), nl = filt("lowpass", 3000); n.buffer = this.SH.noise; n.start(t); n.stop(t + dur + 0.2);
      lfo.connect(la).connect(bp.frequency);
      for (const [nn, det] of [[0, -9], [7, 7], [12, 3]]) { const o = osc("sawtooth", this.A2 * 2 ** (nn / 12)); o.detune.value = det; o.connect(bp); o.start(t); o.stop(t + dur + 0.2); }
      n.loop = true; n.connect(nl).connect(gainN(0.4)).connect(bp);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.05, t + dur * 0.25); env.gain.setValueAtTime(0.05, t + dur * 0.85); env.gain.linearRampToValueAtTime(0, t + dur + 0.2);
      bp.connect(env).connect(this.synth); lfo.start(t); lfo.stop(t + dur + 0.2); this.send(env, this.dIn, 0.5); this.send(env, this.revIn, 0.5);
    }
    texStab(t, v) { // one filtered stab every 2 bars on step 7
      const env = g0(), lp = filt("lowpass", 1400, 6);
      lp.frequency.setValueAtTime(2600, t); lp.frequency.setTargetAtTime(500, t, 0.05);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.05 * v, t + 0.003); env.gain.setTargetAtTime(0, t + 0.02, 0.07);
      for (const n of [0, 3, 10]) { const o = osc("square", this.A3 * 2 ** (n / 12)); o.connect(lp); o.start(t); o.stop(t + 0.5); }
      lp.connect(filt("highpass", 220)).connect(env).connect(this.synth); this.send(env, this.dIn, 0.7); this.send(env, this.revIn, 0.35);
    }
    riser(t, dur) {
      const n = ctx.createBufferSource(); n.buffer = this.SH.noise; n.loop = true; const bp = filt("bandpass", 400, 1.8), env = g0();
      bp.frequency.setValueAtTime(350, t); bp.frequency.exponentialRampToValueAtTime(9000, t + dur);
      env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.1, t + dur); env.gain.setTargetAtTime(0, t + dur, 0.01);
      n.connect(bp).connect(env).connect(this.trackHp); this.send(env, this.revIn, 0.3); n.start(t); n.stop(t + dur + 0.1);
    }
    subDrop(t) { const o = osc("sine", 90), env = g0(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(36, t + 0.7);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.35, t + 0.004); env.gain.setTargetAtTime(0, t + 0.05, 0.25); o.connect(env).connect(this.kbus); o.start(t); o.stop(t + 1.6); }
    crash(t, lvl = 1) {
      for (const [pan, off] of [[-0.55, 0.1], [0.55, 0.9]]) { const s = this.src(this.SH.ride, t, 2.2, off), n = this.src(this.SH.noise, t, 2.2, off), hp = filt("highpass", 4200), env = g0(), m = gainN(0.5);
        n.connect(m); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.22 * lvl, t + 0.002); env.gain.setTargetAtTime(0, t + 0.01, 0.5);
        s.connect(hp); m.connect(hp); hp.connect(env).connect(panner(pan)).connect(this.drums); this.send(env, this.revIn, 0.25); }
    }
    silence() { if (!ctx) return; const now = ctx.currentTime; if (this.aOsc) { holdAt(this.aVca.gain, now); this.aVca.gain.setTargetAtTime(0, now, 0.01); } this.rumIn.gain.setTargetAtTime(0, now, 0.01); }
  }

  // ------------------------------------------------------------------ the mixer: channels, crossfader, beat FX, master
  // Isolator after the Xone:92/96 (R45 4.1): Linkwitz-Riley (two cascaded Butterworth) splits at 300 Hz and 2.4 kHz; low and high from
  // kill (-inf) to +6 dB, mid from -27 dB to +6 dB. Below the centre the knob follows dB (with a kill at full left for low and high).
  const XO = [300, 2400];
  const eqGain = (v, floor = -Infinity) => { if (v > 0.5) return 10 ** ((((v - 0.5) / 0.5) * 6) / 20); if (v <= 0.005) return floor === -Infinity ? 0 : 10 ** (floor / 20);
    const db = Math.max(floor === -Infinity ? -40 : floor, -40 * (1 - v / 0.5) ** 1.3); return 10 ** (db / 20); };
  function channel(input, sum) {
    const trim = gainN(1); input.connect(trim);
    const lr = (type, f, n) => { let a = filt(type, f), b = a; for (let i = 1; i < n; i++) { const x = filt(type, f); b.connect(x); b = x; } return [a, b]; };
    const [l1, l2] = lr("lowpass", XO[0], 2), [h1, h2] = lr("highpass", XO[0], 2), [m1, m2] = lr("lowpass", XO[1], 2), [t1, t2] = lr("highpass", XO[1], 2);
    const lo = gainN(1), mi = gainN(1), hi = gainN(1), eqOut = gainN(1);
    trim.connect(l1); l2.connect(lo).connect(eqOut); trim.connect(h1); h2.connect(m1); m2.connect(mi).connect(eqOut); h2.connect(t1); t2.connect(hi).connect(eqOut);
    const lp = filt("lowpass", 22000, 0.707), hp = filt("highpass", 10, 0.707), fader = gainN(1), xf = gainN(1), post = gainN(1);
    eqOut.connect(lp).connect(hp).connect(fader).connect(xf).connect(post);
    const dry = gainN(1), send = gainN(0); post.connect(dry).connect(sum); post.connect(send);
    const an = ctx.createAnalyser(); an.fftSize = 1024; post.connect(an);
    return { trim, lo, mi, hi, lp, hp, fader, xf, post, dry, send, an, buf: new Float32Array(1024), peak: 0 };
  }
  function buildMixer(c) {
    ctx = c; const SH = shared(c);
    const sum = gainN(1), pre = gainN(0.6), clip = shaper(softClip(0.9)), post = gainN(1.8), lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -1.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.06;
    const masterDry = gainN(1), masterOut = gainN(1), mSend = gainN(0), level = gainN(0.8);
    sum.connect(masterDry).connect(masterOut); sum.connect(mSend);
    masterOut.connect(level).connect(pre).connect(clip).connect(post).connect(lim);
    const split = ctx.createChannelSplitter(2), anL = ctx.createAnalyser(), anR = ctx.createAnalyser(); anL.fftSize = anR.fftSize = 1024;
    lim.connect(split); split.connect(anL, 0); split.connect(anR, 1); lim.connect(ctx.destination);
    // beat FX: one unit; source A, B or master; echo and reverb add to the dry signal and spill over when switched off,
    // the others replace it while on.
    const fxIn = gainN(1), fxOut = gainN(1); fxOut.connect(masterOut);
    const E = {}; // echo: ping-pong, darker each repeat
    E.in = gainN(0); E.l = ctx.createDelay(4); E.r = ctx.createDelay(4); E.fb = gainN(0.5); E.wet = gainN(0.8);
    fxIn.connect(E.in).connect(filt("highpass", 200)).connect(E.l); E.l.connect(filt("lowpass", 4500, 0.5)).connect(E.r); E.r.connect(E.fb).connect(E.l);
    E.l.connect(panner(-0.6)).connect(E.wet); E.r.connect(panner(0.6)).connect(E.wet); E.wet.connect(fxOut);
    const R = {}; R.in = gainN(0); R.cv = ctx.createConvolver(); R.cv.buffer = impulse(3.6, 2, 7000, 700, 0.02); R.wet = gainN(1);
    fxIn.connect(R.in).connect(filt("highpass", 250)).connect(R.cv).connect(R.wet).connect(fxOut);
    const F = {}; F.in = gainN(0); F.d = ctx.createDelay(0.05); F.d.delayTime.value = 0.004; F.fb = gainN(0.7); F.lfo = osc("triangle", 0.5); F.amt = gainN(0.0035); F.wet = gainN(0.8); F.dry = gainN(0.8);
    F.lfo.connect(F.amt).connect(F.d.delayTime); F.lfo.start(); fxIn.connect(F.in); F.in.connect(F.d); F.d.connect(F.fb).connect(F.d); F.d.connect(F.wet).connect(fxOut); F.in.connect(F.dry).connect(fxOut);
    const RO = {}; RO.in = gainN(0); RO.gate = gainN(0); RO.d = ctx.createDelay(4); RO.fb = gainN(0); RO.wet = gainN(1);
    fxIn.connect(RO.in).connect(RO.gate).connect(RO.d); RO.d.connect(RO.fb).connect(RO.d); RO.d.connect(RO.wet).connect(fxOut);
    const T = {}; T.in = gainN(0); T.vca = gainN(1); fxIn.connect(T.in).connect(T.vca).connect(fxOut);
    const C = {}; C.in = gainN(0); C.sh = ctx.createWaveShaper(); C.sh.curve = crushCurve(6); C.lp = filt("lowpass", 6000, 0.7); fxIn.connect(C.in).connect(C.sh).connect(C.lp).connect(gainN(0.8)).connect(fxOut);
    M = { SH, sum, masterDry, masterOut, mSend, level, lim, anL, anR, fxIn, E, R, F, RO, T, C, bufL: new Float32Array(1024), bufR: new Float32Array(1024), pkL: 0, pkR: 0 };
    M.ch = { A: channel(gainN(1), sum), B: channel(gainN(1), sum) };
    for (const id of ["A", "B"]) { M.ch[id].send.connect(fxIn); }
    mSend.connect(fxIn);
    M.deck = { A: new Deck("A", M.ch.A.trim, SH), B: new Deck("B", M.ch.B.trim, SH) };
    // the channel's trim was created as input above; decks connect into it
    return M;
  }

  // ------------------------------------------------------------------ state of the controls (applied to the graph)
  const S = { // knob values 0..1; faders 0..1
    A: { trim: 0.5, hi: 0.5, mid: 0.5, low: 0.5, filter: 0.5, fader: 0.85, pitch: 0 },
    B: { trim: 0.5, hi: 0.5, mid: 0.5, low: 0.5, filter: 0.5, fader: 0.85, pitch: 0 },
    xf: 0.5, curve: "smooth", level: 0.75,
    fx: { type: "echo", beat: 0.75, depth: 0.5, target: "M", on: false },
    master: "A", auto: null,
  };
  const trimGain = (v) => 10 ** (((v - 0.5) * 2 * 9) / 20); // -9 to +9 dB
  function applyChannel(id, now) {
    if (!M) return;
    const c = M.ch[id], s = S[id], t = ctx.currentTime, set = (p, v, tc = 0.015) => (now ? (p.value = v) : p.setTargetAtTime(v, t, tc));
    set(c.trim.gain, trimGain(s.trim)); set(c.lo.gain, eqGain(s.low)); set(c.mi.gain, eqGain(s.mid, -27)); set(c.hi.gain, eqGain(s.hi));
    const f = s.filter, dz = 0.03;
    if (f < 0.5 - dz) { const a = (0.5 - dz - f) / (0.5 - dz); set(c.lp.frequency, 20000 * (90 / 20000) ** a, 0.02); set(c.lp.Q, 0.9 + a * 2.6); set(c.hp.frequency, 10); set(c.hp.Q, 0.707); }
    else if (f > 0.5 + dz) { const a = (f - 0.5 - dz) / (0.5 - dz); set(c.hp.frequency, 20 * (9000 / 20) ** a, 0.02); set(c.hp.Q, 0.9 + a * 2.6); set(c.lp.frequency, 22000); set(c.lp.Q, 0.707); }
    else { set(c.lp.frequency, 22000); set(c.hp.frequency, 10); set(c.lp.Q, 0.707); set(c.hp.Q, 0.707); }
    set(c.fader.gain, s.fader <= 0 ? 0 : s.fader ** 2.2 / 0.85 ** 2.2 * 0.92);
    applyXf(now);
  }
  function xfGains() {
    const x = S.xf;
    if (S.curve === "cut") return [clamp((1 - x) / 0.04, 0, 1), clamp(x / 0.04, 0, 1)];
    if (S.curve === "power") return [Math.cos((x * Math.PI) / 2), Math.sin((x * Math.PI) / 2)]; // constant power: -3 dB each at the centre
    return [Math.cos((x * Math.PI) / 2) / Math.SQRT1_2 > 1 ? 1 : Math.cos((x * Math.PI) / 2) / Math.SQRT1_2, Math.sin((x * Math.PI) / 2) / Math.SQRT1_2 > 1 ? 1 : Math.sin((x * Math.PI) / 2) / Math.SQRT1_2];
  }
  function applyXf(now) { if (!M) return; const [a, b] = xfGains(), t = ctx.currentTime; for (const [id, g] of [["A", a], ["B", b]]) { if (now) M.ch[id].xf.gain.value = g; else M.ch[id].xf.gain.setTargetAtTime(g, t, 0.008); } }
  function applyMaster() { if (M) M.level.gain.setTargetAtTime(0.85 * (S.level / 0.75) ** 2, ctx.currentTime, 0.03); }
  const masterDeck = () => { const A = M?.deck.A, B = M?.deck.B; if (A?.playing && !B?.playing) return A; if (B?.playing && !A?.playing) return B; return M?.deck[S.master] || A; };
  const fxBeat = () => (60 / (masterDeck()?.bpm || 150)) * S.fx.beat;
  function applyFx() {
    if (!M) return;
    const t = ctx.currentTime, X = S.fx, on = X.on, d = X.depth, tc = 0.01, set = (p, v, k = tc) => p.setTargetAtTime(v, t, k);
    const additive = X.type === "echo" || X.type === "reverb";
    // routing: which source feeds the unit, and whether its dry path stays
    for (const [id, send, dry] of [["A", M.ch.A.send, M.ch.A.dry], ["B", M.ch.B.send, M.ch.B.dry], ["M", M.mSend, M.masterDry]]) {
      const tgt = X.target === id; set(send.gain, on && tgt ? 1 : 0); set(dry.gain, on && tgt && !additive ? 0 : 1);
    }
    const sel = (k) => (X.type === k ? 1 : 0);
    if (M.fxFed !== X.type) { M.fxIn.disconnect(); M.fxIn.connect({ echo: M.E, reverb: M.R, flanger: M.F, roll: M.RO, trans: M.T, crush: M.C }[X.type].in); M.fxFed = X.type; } // idle effects get no input
    set(M.E.in.gain, sel("echo")); set(M.R.in.gain, sel("reverb")); set(M.F.in.gain, sel("flanger")); set(M.RO.in.gain, sel("roll")); set(M.T.in.gain, sel("trans")); set(M.C.in.gain, sel("crush"));
    const b = fxBeat();
    M.E.l.delayTime.setTargetAtTime(b, t, 0.02); M.E.r.delayTime.setTargetAtTime(b, t, 0.02); set(M.E.fb.gain, 0.25 + d * 0.5); set(M.E.wet.gain, 0.3 + d * 0.8);
    set(M.R.wet.gain, d * 1.4);
    M.F.lfo.frequency.setTargetAtTime(1 / (b * 8), t, 0.05); set(M.F.wet.gain, 0.4 + d * 0.5); set(M.F.dry.gain, 1 - d * 0.4); set(M.F.fb.gain, 0.5 + d * 0.35);
    M.C.sh.curve = crushCurve(Math.round(10 - d * 7)); set(M.C.lp.frequency, 9000 - d * 6000);
    if (X.type === "roll") { const at = roll(on, b); if (on && at) { const tgt = X.target === "M" ? M.masterDry : M.ch[X.target].dry; holdAt(tgt.gain, t); tgt.gain.setValueAtTime(1, t); tgt.gain.setValueAtTime(0, at); } } else roll(false);
    if (X.type === "trans") trans(on, b, d); else trans(false);
  }
  let rollOn = false;
  function roll(on, len) { // capture one beat-fraction of audio on the next beat and repeat it until switched off
    const R = M.RO, t = ctx.currentTime;
    if (on && !rollOn) { const md = masterDeck(), q = md?.playing ? nextBeat(md, t) : t + 0.01; R.d.delayTime.setValueAtTime(len, t); holdAt(R.gate.gain, q); R.gate.gain.setValueAtTime(1, q); R.gate.gain.setValueAtTime(0, q + len); holdAt(R.fb.gain, q); R.fb.gain.setValueAtTime(1, q + len); rollOn = true; return q + len; }
    else if (!on && rollOn) { holdAt(R.gate.gain, t); R.gate.gain.setValueAtTime(0, t); holdAt(R.fb.gain, t); R.fb.gain.setTargetAtTime(0, t, 0.01); rollOn = false; }
  }
  let transOsc = null;
  function trans(on, len, depth) { // gate chopped on the beat grid
    const T = M.T, t = ctx.currentTime;
    if (transOsc) { try { transOsc.stop(); } catch (_) {} transOsc.disconnect(); transOsc = null; T.vca.gain.cancelScheduledValues(t); T.vca.gain.value = 1; }
    if (!on) return;
    const md = masterDeck(), q = md?.playing ? nextBeat(md, t) : t + 0.01, o = osc("square", 1 / len), sh = ctx.createWaveShaper(), c = new Float32Array(256);
    for (let i = 0; i < 256; i++) c[i] = i >= 128 ? 0.5 : 0.5 - depth; // square +1 -> full; -1 -> 1 - 2*depth after the base of 0.5
    sh.curve = c; T.vca.gain.value = 0.5; o.connect(sh).connect(T.vca.gain); o.start(q); transOsc = o;
  }
  function nextBeat(d, t) { const p = d.posAt(t), sd = d.sd(), next = Math.ceil(p / 4 - 1e-6) * 4; return t + (next - p) * sd; }
  function nextBar(d, t, bars = 1) { const p = d.posAt(t), sd = d.sd(), q = bars * 16, next = Math.ceil(p / q - 1e-6) * q; return { t: t + (next - p) * sd, step: next }; }

  // ------------------------------------------------------------------ transport
  let timer = 0; const LOOKAHEAD = 0.25; // seconds of audio scheduled ahead; the main thread can stall this long without a gap
  function tick() { if (!M) return; for (const d of Object.values(M.deck)) if (d.playing) while (d.nextT < ctx.currentTime + LOOKAHEAD) d.advance(); autoTick(); }
  async function ensure() {
    if (!ctx) { buildMixer(new AC()); for (const id of ["A", "B"]) { M.deck[id].load(TRACKS.find((x) => x.id === loaded[id])); applyChannel(id, true); } applyMaster(); applyFx(); timer = setInterval(tick, 25); }
    if (ctx.state === "suspended") await ctx.resume();
  }
  const loaded = { A: "t1", B: "t5" };
  async function play(id) {
    await ensure();
    const d = M.deck[id], o = M.deck[id === "A" ? "B" : "A"];
    if (d.playing) { d.playing = false; d.silence(); render(); return; }
    if (d.sync && o.playing) { d.pitch = o.bpm / d.base - 1; S[id].pitch = d.pitch; d.setTempoFx(); const q = nextBar(o, ctx.currentTime); d.nextT = q.t; d.step = Math.floor(d.step / 16) * 16 + (q.step % 16); }
    else d.nextT = ctx.currentTime + 0.05;
    d.anchors = []; d.playing = true; if (!o.playing) S.master = id; render();
  }
  function cue(id) { if (!M) return; const d = M.deck[id]; d.playing = false; d.silence(); d.step = 0; d.loop = null; d.anchors = []; render(); }
  function syncDeck(id) {
    const d = M?.deck[id]; if (!d) { S.syncReq = id; return; } const o = M.deck[id === "A" ? "B" : "A"];
    d.sync = !d.sync;
    if (d.sync && o.track) {
      d.pitch = clamp(o.bpm / d.base - 1, -0.16, 0.16); S[id].pitch = d.pitch; d.setTempoFx();
      if (d.playing && o.playing) { // phase: line the decks' bar grids up
        const t = ctx.currentTime, po = o.posAt(t), pd = d.posAt(t), off = (((po % 16) - (pd % 16)) + 24) % 16 - 8; // in 16ths, -8..8
        d.nextT -= (off - Math.round(off)) * d.sd(); // fractional part: slide the clock
        const whole = Math.round(off); const N = d.total * 16; d.step = (((d.step + whole) % N) + N) % N; d.anchors = [];
      }
    }
    render();
  }
  function setPitch(id, p) { const d = M?.deck[id]; S[id].pitch = p; if (d) { d.pitch = p; d.setTempoFx(); } const o = M?.deck[id === "A" ? "B" : "A"]; if (o?.sync && o.track) { o.pitch = clamp(d.bpm / o.base - 1, -0.16, 0.16); S[o.id].pitch = o.pitch; o.setTempoFx(); } applyFx(); render(); }
  function setLoop(id, beats) {
    const d = M?.deck[id]; if (!d) return;
    if (d.loop && d.loop.beats === beats) { d.loop = null; render(); return; }
    const p = Math.floor(d.posAt(ctx.currentTime)), len = beats * 4, start = Math.floor(p / len) * len; d.loop = { start, end: start + len, beats }; render();
  }
  function loadTrack(id, tid) {
    loaded[id] = tid;
    if (M) { const d = M.deck[id]; d.playing = false; d.silence(); d.load(TRACKS.find((x) => x.id === tid)); d.pitch = 0; S[id].pitch = 0; if (d.sync) { d.sync = false; syncDeck(id); } }
    paintDeckStatic(id); render();
  }

  // ------------------------------------------------------------------ auto-mix: a 16-bar bass swap from the playing deck to the other
  async function autoMix() {
    if (S.auto) { S.auto = null; caption("idle"); render(); return; }
    await ensure();
    const from = M.deck.A.playing && !M.deck.B.playing ? "A" : M.deck.B.playing && !M.deck.A.playing ? "B" : M.deck.A.playing ? S.master : null;
    if (!from) { await play("A"); return autoMix(); }
    const to = from === "A" ? "B" : "A", d = M.deck[to], o = M.deck[from];
    if (d.playing) { d.playing = false; d.silence(); }
    cue(to); d.step = 16 * 16; // start the incoming track at its build: drums, no long intro
    set(to, "low", 0); set(to, "hi", 0.3); set(to, "filter", 0.5); set(to, "fader", 0); set(to, "mid", 0.5);
    if (!d.sync) syncDeck(to);
    const q = nextBar(o, ctx.currentTime, 4); d.nextT = q.t; d.anchors = []; d.playing = true;
    S.xf = 0.5; setXf(0.5);
    S.auto = { from, to, t0: q.t, phase: "wait" }; caption("wait"); render();
  }
  function set(id, k, v) { S[id][k] = v; const el = $(`[data-ch="${id}"][data-k="${k}"]`); if (el) { el.value = String(Math.round(v * 1000)); paintKnob(el); } applyChannel(id); }
  function autoTick() {
    const A = S.auto; if (!A) return;
    const t = ctx.currentTime, to = M.deck[A.to], bar = (t - A.t0) / (to.sd() * 16); // bars since the incoming deck started
    const sw = A.t0 + 8 * 16 * to.sd();
    if (bar < 0) return;
    if (A.phase === "wait") { A.phase = "in"; caption("in"); }
    if (bar < 8) { const k = bar / 8; set(A.to, "fader", 0.85 * Math.min(1, k * 1.6)); set(A.to, "hi", 0.3 + 0.2 * k); }
    if (A.phase === "in" && !A.swapped) { // the swap is scheduled exactly on the bar line
      const cf = M.ch[A.from].lo.gain, ct = M.ch[A.to].lo.gain; holdAt(cf, sw); cf.setValueAtTime(0, sw); holdAt(ct, sw); ct.setValueAtTime(1, sw); A.swapped = true;
    }
    if (bar >= 8 && A.phase === "in") { A.phase = "out"; S[A.from].low = 0; S[A.to].low = 0.5; syncKnob(A.from, "low"); syncKnob(A.to, "low"); caption("swap"); }
    if (bar >= 8 && bar < 16) { const k = (bar - 8) / 8; set(A.from, "filter", 0.5 + 0.42 * k); set(A.from, "fader", 0.85 * (1 - k ** 1.6)); setXf(A.to === "B" ? 0.5 + 0.5 * k : 0.5 - 0.5 * k); if (bar > 9) caption("out"); }
    if (bar >= 16) {
      const f = M.deck[A.from]; f.playing = false; f.silence(); set(A.from, "filter", 0.5); set(A.from, "low", 0.5); set(A.from, "fader", 0.85);
      S.master = A.to; S.auto = null; caption("done", A); render();
    }
  }
  function caption(k, A = S.auto) { const el = $(".bx-cap"); if (!el) return; const a = A?.from || "A", b = A?.to || "B"; el.textContent = (L.cap[k] || "").replace("{a}", a).replace("{b}", b); }

  // ------------------------------------------------------------------ UI: knobs (vertical drag + keyboard), faders, buttons
  function paintKnob(el) { const w = el.closest(".kn"); if (w) w.style.setProperty("--a", String(-135 + (el.value / 1000) * 270)); }
  function syncKnob(id, k) { const el = $(`[data-ch="${id}"][data-k="${k}"]`); if (el) { el.value = String(Math.round(S[id][k] * 1000)); paintKnob(el); } }
  function userTouched() { if (S.auto) { S.auto = null; caption("idle"); render(); } }
  $$(".kn").forEach((w) => {
    const inp = $("input", w);
    paintKnob(inp);
    let y0 = 0, v0 = 0;
    w.addEventListener("pointerdown", (e) => { if (e.button !== 0) return; e.preventDefault(); w.setPointerCapture(e.pointerId); y0 = e.clientY; v0 = +inp.value; inp.focus({ preventScroll: true }); w.classList.add("grab"); });
    w.addEventListener("pointermove", (e) => { if (!w.hasPointerCapture(e.pointerId)) return; const v = clamp(v0 + (y0 - e.clientY) * (e.shiftKey ? 1 : 5), 0, 1000); inp.value = String(v); inp.dispatchEvent(new Event("input", { bubbles: true })); });
    w.addEventListener("pointerup", () => w.classList.remove("grab"));
    w.addEventListener("dblclick", () => { inp.value = inp.defaultValue; inp.dispatchEvent(new Event("input", { bubbles: true })); });
  });
  $$("input[data-ch]").forEach((inp) => inp.addEventListener("input", () => {
    const id = inp.dataset.ch, k = inp.dataset.k; userTouched(); S[id][k] = inp.value / 1000; paintKnob(inp); applyChannel(id);
  }));
  $$(".kill").forEach((b) => b.addEventListener("click", () => { const id = b.dataset.ch, k = b.dataset.k; userTouched(); const was = S[id][k] === 0; S[id][k] = was ? (b.dataset.prev ? +b.dataset.prev : 0.5) : 0; if (!was) b.dataset.prev = String(S[id][k] || 0.5); syncKnob(id, k); applyChannel(id); render(); }));
  function setXf(v) { S.xf = v; const x = $(".bx-xf"); if (x) x.value = String(Math.round(v * 1000)); applyXf(); }
  $(".bx-xf").addEventListener("input", (e) => { userTouched(); setXf(e.target.value / 1000); });
  $(".bx-xf").addEventListener("dblclick", (e) => { setXf(0.5); });
  $$(".bx-curve button").forEach((b) => b.addEventListener("click", () => { S.curve = b.dataset.curve; applyXf(); render(); }));
  $(".bx-level").addEventListener("input", (e) => { S.level = e.target.value / 1000; paintKnob(e.target); applyMaster(); });
  $$(".bx-play").forEach((b) => b.addEventListener("click", () => { userTouched(); play(b.dataset.deck); }));
  $$(".bx-cue").forEach((b) => b.addEventListener("click", () => { userTouched(); cue(b.dataset.deck); }));
  $$(".bx-sync").forEach((b) => b.addEventListener("click", async () => { await ensure(); syncDeck(b.dataset.deck); }));
  $$(".bx-loop button").forEach((b) => b.addEventListener("click", () => setLoop(b.closest(".bx-loop").dataset.deck, +b.dataset.beats)));
  $$(".bx-pitch").forEach((r) => r.addEventListener("input", () => { const id = r.dataset.deck; if (M?.deck[id].sync && M.deck[id === "A" ? "B" : "A"].playing) { M.deck[id].sync = false; } setPitch(id, r.value / 1000); }));
  $$(".bx-pitch").forEach((r) => r.addEventListener("dblclick", () => { r.value = "0"; setPitch(r.dataset.deck, 0); }));
  $$(".bx-fx-type button").forEach((b) => b.addEventListener("click", () => { S.fx.type = b.dataset.fx; applyFx(); render(); }));
  $$(".bx-fx-beat button").forEach((b) => b.addEventListener("click", () => { S.fx.beat = +b.dataset.beat; applyFx(); render(); }));
  $$(".bx-fx-tgt button").forEach((b) => b.addEventListener("click", () => { S.fx.target = b.dataset.tgt; applyFx(); render(); }));
  $(".bx-fx-depth").addEventListener("input", (e) => { S.fx.depth = e.target.value / 1000; paintKnob(e.target); applyFx(); });
  $(".bx-fx-on").addEventListener("click", async () => { await ensure(); S.fx.on = !S.fx.on; applyFx(); render(); });
  $(".bx-auto").addEventListener("click", () => autoMix());
  $$(".bx-cf button").forEach((b) => b.addEventListener("click", () => { // crate filter by style
    $$(".bx-cf button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $$("[data-track]").forEach((row) => { row.hidden = b.dataset.cf !== "all" && row.dataset.style !== b.dataset.cf; });
  }));
  $$(".bx-load").forEach((b) => b.addEventListener("click", () => { userTouched(); loadTrack(b.dataset.deck, b.closest("[data-track]").dataset.track); }));
  $$(".bx-hc button").forEach((b) => b.addEventListener("click", async () => { // hot cue: jump to the section's first bar, on the next bar line
    await ensure(); const id = b.closest(".bx-deck").dataset.deck, d = M.deck[id], step = d.starts[+b.dataset.sec] * 16; userTouched();
    if (d.playing) d.pendingJump = step; else { d.step = step; d.anchors = []; } d.loop = null; render();
  }));
  $$(".bx-ov").forEach((cv) => cv.addEventListener("click", (e) => { // jump to the clicked phrase, on the next bar line
    const id = cv.dataset.deck, d = M?.deck[id]; if (!d) return; const r = cv.getBoundingClientRect(), bar = Math.floor(((e.clientX - r.left) / r.width) * d.total / 8) * 8;
    if (d.playing) d.pendingJump = bar * 16; else { d.step = bar * 16; d.anchors = []; } d.loop = null; render();
  }));
  document.addEventListener("visibilitychange", () => { if (document.hidden && M) for (const d of Object.values(M.deck)) if (d.playing) { d.playing = false; d.silence(); render(); } });

  // ------------------------------------------------------------------ rendering: deck readouts, waveforms, meters
  const keyName = (k) => `${CAMELOT_MINOR[k]} · ${NOTES[k]}m`;
  function paintDeckStatic(id) {
    const tr = TRACKS.find((x) => x.id === loaded[id]), el = $(`.bx-deck[data-deck="${id}"]`);
    $(".bx-title", el).textContent = tr.title; $(".bx-style", el).textContent = $(`[data-track="${tr.id}"] .bx-tstyle`)?.textContent || tr.style;
    $(".bx-key", el).textContent = keyName(tr.key);
    $$("[data-track]").forEach((row) => row.querySelectorAll(".bx-load").forEach((b) => b.setAttribute("aria-pressed", String(loaded[b.dataset.deck] === row.dataset.track))));
    staticMaps[id] = trackMap(tr); buildStrip(id); if (UI[id]) UI[id].last = {}; drawOverview(id);
  }
  const staticMaps = {};
  const idle = {}; for (const id of ["A", "B"]) Object.defineProperty(idle, id, { get() { const tr = TRACKS.find((x) => x.id === loaded[id]), st = STYLES[tr.style];
    return { playing: false, step: 0, loop: null, style: st, total: totalBars(st), sd: () => 60 / tr.bpm / 4 }; } });
  function render() {
    for (const id of ["A", "B"]) {
      const d = M?.deck[id], el = $(`.bx-deck[data-deck="${id}"]`), tr = TRACKS.find((x) => x.id === loaded[id]);
      const playing = !!d?.playing, bpm = d ? d.bpm : tr.bpm, pitch = S[id].pitch;
      const pb = $(".bx-play", el); pb.setAttribute("aria-pressed", String(playing)); pb.setAttribute("aria-label", `${playing ? L.pause : L.play} ${id}`);
      $(".bx-bpm", el).textContent = bpm.toFixed(1); $(".bx-pct", el).textContent = `${pitch >= 0 ? "+" : "−"}${Math.abs(pitch * 100).toFixed(1)}%`;
      $(".bx-pitch", el).value = String(Math.round(pitch * 1000));
      $(".bx-sync", el).setAttribute("aria-pressed", String(!!d?.sync));
      $$(".bx-loop button", el).forEach((b) => b.setAttribute("aria-pressed", String(!!d?.loop && d.loop.beats === +b.dataset.beats)));
      el.classList.toggle("on", playing); el.classList.toggle("master", playing && (S.master === id || !M.deck[id === "A" ? "B" : "A"].playing));
    }
    for (const b of $$(".kill")) b.setAttribute("aria-pressed", String(S[b.dataset.ch][b.dataset.k] === 0));
    $$(".bx-curve button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.curve === S.curve)));
    $$(".bx-fx-type button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fx === S.fx.type)));
    $$(".bx-fx-beat button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.beat === S.fx.beat)));
    $$(".bx-fx-tgt button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tgt === S.fx.target)));
    $(".bx-fx-on").setAttribute("aria-pressed", String(S.fx.on));
    const ab = $(".bx-auto"); ab.setAttribute("aria-pressed", String(!!S.auto)); $(".bx-auto-l", ab).textContent = S.auto ? L.autoStop : L.auto;
    box.classList.toggle("playing", !!(M && (M.deck.A.playing || M.deck.B.playing)));
  }
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);
  // Canvas sizes come from a ResizeObserver, never from layout reads inside the frame loop (those forced a layout every frame).
  const size = new Map();
  const ro = new ResizeObserver((es) => { for (const e of es) { const cv = e.target, k = dpr(), w = Math.max(1, Math.round(e.contentRect.width * k)), h = Math.max(1, Math.round(e.contentRect.height * k));
    size.set(cv, { w, h, k, cw: e.contentRect.width }); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } if (cv.classList.contains("bx-ov")) drawOverview(cv.dataset.deck); } });
  const fit = (cv) => { const z = size.get(cv); return z ? [z.w, z.h, z.k] : [cv.width, cv.height, dpr()]; };
  const COL = { low: [62, 120, 255], mid: [255, 166, 64], high: [236, 240, 230] };
  // One strip per loaded track: the whole arrangement at one pixel per sub-step, drawn once. The frame loop only slides it.
  const STRIP_H = 96;
  function buildStrip(id) {
    const mp = staticMaps[id], n = mp.low.length, cv = document.createElement("canvas"); cv.width = n; cv.height = STRIP_H;
    const g = cv.getContext("2d"), mid = STRIP_H / 2;
    for (const [arr, c, sc] of [[mp.low, COL.low, 0.95], [mp.mid, COL.mid, 0.6], [mp.high, COL.high, 0.32]]) {
      g.fillStyle = `rgb(${c})`;
      for (let i = 0; i < n; i++) { const v = arr[i] * sc * (STRIP_H * 0.48); if (v >= 0.5) g.fillRect(i, mid - v, 1, v * 2); }
    }
    strips[id] = cv;
  }
  const strips = {};
  function drawOverview(id) {
    const cv = $(`.bx-ov[data-deck="${id}"]`), g = cv.getContext("2d"), [w, h, k] = fit(cv), mp = staticMaps[id]; if (!mp) return; g.clearRect(0, 0, w, h);
    const n = mp.low.length, per = n / w;
    for (let x = 0; x < w; x++) {
      let lo = 0, mi = 0, hi = 0; const a = Math.floor(x * per), b = Math.floor((x + 1) * per);
      for (let i = a; i < b; i++) { lo += mp.low[i]; mi += mp.mid[i]; hi += mp.high[i]; } const c = Math.max(1, b - a); lo = Math.min(1, (lo / c) * 2.2); mi = Math.min(1, (mi / c) * 2.6); hi = Math.min(1, (hi / c) * 2.2);
      const draw = (v, c, s) => { const bh = v * (h - 14 * k) * s; g.fillStyle = `rgb(${c})`; g.fillRect(x, (h - 14 * k) / 2 - bh / 2 + 14 * k, 1, bh); };
      draw(lo, COL.low, 1); draw(mi, COL.mid, 0.7); draw(hi, COL.high, 0.4);
    }
    g.font = `${10 * k}px ui-monospace, monospace`; g.fillStyle = "rgba(233,235,228,0.55)"; let b0 = 0;
    SECS.forEach((s, i) => { const x = (b0 / mp.total) * w; g.fillRect(x, 0, Math.max(1, k), h); const seg = (mp.bars[i] / mp.total) * w; if (g.measureText(L.sec[s]).width + 8 * k < seg) g.fillText(L.sec[s], x + 4 * k, 10 * k); b0 += mp.bars[i]; });
  }
  // Elements the frame loop touches, looked up once; each value is written only when it changes.
  const UI = {};
  for (const id of ["A", "B"]) {
    const el = $(`.bx-deck[data-deck="${id}"]`), cv = $(`.bx-wave[data-deck="${id}"]`), ov = $(`.bx-ov[data-deck="${id}"]`);
    UI[id] = { el, cv, g: cv.getContext("2d"), ov, ovw: ov.parentElement, jog: $(".bx-jog", el), jt: $(".bx-jt", el), pos: $(".bx-pos", el), sec: $(".bx-sec", el),
               beats: $$(".bx-beats i", el), hc: $$(".bx-hc button", el), meter: $(`.bx-meter[data-ch="${id}"]`), last: {} };
    ro.observe(cv); ro.observe(ov);
  }
  const phaseEl = $(".bx-phase"), phaseBar = $(".bx-phase span"), mL = $(".bx-meter[data-ch='L']"), mR = $(".bx-meter[data-ch='R']"); ro.observe(phaseBar);
  const setText = (u, k, el, v) => { if (u.last[k] !== v) { u.last[k] = v; el.textContent = v; } };
  const setVar = (u, k, el, name, v) => { if (u.last[k] !== v) { u.last[k] = v; el.style.setProperty(name, v); } };
  // The loop runs only while the booth is on screen (an IntersectionObserver, not a layout read per frame).
  let onScreen = false; new IntersectionObserver((es) => { onScreen = es.some((e) => e.isIntersecting); }).observe(box);
  function frame() {
    requestAnimationFrame(frame);
    if (!onScreen) return;
    const t = M ? ctx.currentTime : 0;
    if (M && S.auto) autoTick();
    for (const id of ["A", "B"]) {
      const d = M ? M.deck[id] : idle[id], pos = d.playing ? d.posAt(t) : d.step, u = UI[id], mp = staticMaps[id], strip = strips[id];
      // the scrolling waveform: the strip slid under a fixed playhead at 40 %, six bars across, beat grid on top
      const [w, h, k] = fit(u.cv), g = u.g, n = mp.low.length, span = 16 * 6 * 4, px = w / span, head = w * 0.4, startQ = pos * 4 - head / px;
      g.clearRect(0, 0, w, h); g.imageSmoothingEnabled = false;
      if (strip) {
        const draw = (from, x0) => { const sx = Math.max(0, from), dx = x0 + (sx - from) * px, sw = Math.min(n - sx, span - (sx - from) - (x0 / px)); if (sw > 0) g.drawImage(strip, sx, 0, sw, STRIP_H, dx, 0, sw * px, h); return sw; };
        const drawn = draw(startQ, 0); if (startQ + span > n) { const rest = (n - Math.max(0, startQ)) * px; draw(d.starts ? d.starts[2] * 64 : 0, Math.max(0, rest)); } void drawn;
        g.fillStyle = "rgba(9,10,9,0.45)"; g.fillRect(0, 0, head, h); // the part already played, dimmed
      }
      g.fillStyle = "rgba(255,255,255,0.07)";
      for (let s = Math.ceil(startQ / 16); s * 16 < startQ + span; s++) { const x = (s * 16 - startQ) * px; g.fillRect(x, 0, s % 4 === 0 ? 1.5 * k : 0.6 * k, h); }
      if (d.loop) { const x0 = (d.loop.start * 4 - startQ) * px, x1 = (d.loop.end * 4 - startQ) * px; g.fillStyle = "rgba(201,250,54,0.14)"; g.fillRect(x0, 0, x1 - x0, h); g.fillStyle = "rgba(201,250,54,0.8)"; g.fillRect(x0, 0, 2 * k, h); g.fillRect(x1 - 2 * k, 0, 2 * k, h); }
      g.fillStyle = "#fff"; g.fillRect(head - k, 0, 2 * k, h);
      // overview playhead and jog: transforms (composited); the progress ring repaints only every 0.25 %
      const frac = pos / (mp.total * 16), ovz = size.get(u.ov);
      if (ovz) setVar(u, "ovx", u.ovw, "--px", `${Math.round(frac * ovz.cw)}px`);
      setVar(u, "ovf", u.ovw, "--pf", (Math.round(frac * 400) / 400).toFixed(4));
      setVar(u, "jr", u.jog, "--r", ((pos / 16) * 360 * 0.55 % 360).toFixed(1));
      setVar(u, "jt", u.jog, "--t", `${(Math.round(frac * 400) / 4).toFixed(2)}%`);
      const secs = pos * d.sd(), bar = Math.floor(pos / 16), beat = Math.floor((pos % 16) / 4) + 1, sname = sectionAt(d.style, bar % d.total).s;
      setText(u, "time", u.jt, `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, "0")}`);
      setText(u, "pos", u.pos, `${bar + 1}.${beat}`); setText(u, "sec", u.sec, L.sec[sname]);
      if (u.last.sname !== sname) { u.last.sname = sname; u.hc.forEach((b, j) => b.classList.toggle("cur", SECS[j] === sname)); }
      const nb = d.playing ? beat - 1 : -1; if (u.last.beat !== nb) { u.last.beat = nb; u.beats.forEach((b, j) => b.classList.toggle("now", j === nb)); }
      if (!M) continue;
      const c = M.ch[id]; c.an.getFloatTimeDomainData(c.buf); let pk = 0; for (const v of c.buf) pk = Math.max(pk, Math.abs(v)); c.peak = Math.max(pk, c.peak * 0.9);
      meter(u.meter, c.peak, u, "m");
    }
    if (!M) return;
    M.anL.getFloatTimeDomainData(M.bufL); M.anR.getFloatTimeDomainData(M.bufR);
    let l = 0, r = 0; for (let i = 0; i < 1024; i++) { l = Math.max(l, Math.abs(M.bufL[i])); r = Math.max(r, Math.abs(M.bufR[i])); }
    M.pkL = Math.max(l, M.pkL * 0.9); M.pkR = Math.max(r, M.pkR * 0.9);
    meter(mL, M.pkL, UI.A, "mL"); meter(mR, M.pkR, UI.A, "mR");
    // phase meter: each deck's position inside the bar, as a translate in pixels
    const pz = size.get(phaseBar);
    if (pz) for (const id of ["A", "B"]) { const d = M.deck[id]; setVar(UI[id], "ph", phaseEl, `--p${id.toLowerCase()}`, d.playing ? `${Math.round(((d.posAt(t) % 16) / 16) * pz.cw)}px` : "-40px"); }
  }
  function meter(el, pk, u, k) { if (!el) return; const db = 20 * Math.log10(pk + 1e-6), v = (Math.round(clamp((db + 36) / 36, 0, 1) * 50) / 50).toFixed(2); setVar(u, k, el, "--m", v); const cl = db > -0.5; if (u.last[k + "c"] !== cl) { u.last[k + "c"] = cl; el.classList.toggle("clip", cl); } }

  // ------------------------------------------------------------------ test hook (?boothdebug): render one deck offline and measure
  if (location.search.includes("boothdebug")) {
    async function renderTrack(tid, fromBar, bars) {
      const tr = TRACKS.find((x) => x.id === tid), sr = 44100, sd = 60 / tr.bpm / 4, steps = bars * 16;
      const keep = { ctx, M }, off = new OfflineAudioContext(2, Math.ceil((steps * sd + 2.5) * sr), sr);
      offline = true; ctx = off; const SH = shared(off), dest = gainN(1), clip = shaper(softClip(0.9)), pre = gainN(0.6), post = gainN(1.8), lim = off.createDynamicsCompressor();
      lim.threshold.value = -1.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.06; dest.connect(pre).connect(clip).connect(post).connect(lim).connect(off.destination);
      const d = new Deck("X", dest, SH); d.load(tr); d.step = fromBar * 16; d.nextT = 0.05; d.automate(sectionAt(d.style, fromBar), 0, fromBar);
      for (let i = 0; i < steps; i++) d.advance();
      const buf = await off.startRendering(); offline = false; ctx = keep.ctx; M = keep.M; return buf;
    }
    function wav(buf) {
      const n = buf.length, a = buf.getChannelData(0), b2 = buf.getChannelData(1), b = new DataView(new ArrayBuffer(44 + n * 4));
      const w = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
      w(0, "RIFF"); b.setUint32(4, 36 + n * 4, true); w(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true);
      b.setUint32(24, buf.sampleRate, true); b.setUint32(28, buf.sampleRate * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); w(36, "data"); b.setUint32(40, n * 4, true);
      for (let i = 0; i < n; i++) { b.setInt16(44 + i * 4, clamp(a[i], -1, 1) * 32767, true); b.setInt16(46 + i * 4, clamp(b2[i], -1, 1) * 32767, true); }
      const u = new Uint8Array(b.buffer); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s);
    }
    function stats(buf) { const a = buf.getChannelData(0), b = buf.getChannelData(1); let pk = 0, e = 0, clip = 0; for (let i = 0; i < a.length; i++) for (const v of [a[i], b[i]]) { const x = Math.abs(v); pk = Math.max(pk, x); if (x >= 0.999) clip++; e += v * v; }
      return { seconds: +(a.length / buf.sampleRate).toFixed(1), peakDb: +(20 * Math.log10(pk)).toFixed(1), rmsDb: +(10 * Math.log10(e / (2 * a.length))).toFixed(1), clipped: clip }; }
    window.__booth = { TRACKS, STYLES, SECS, secStart, events, S, M: () => M, render: async (tid, fromBar, bars) => { const b = await renderTrack(tid, fromBar, bars); return { metrics: stats(b), wav: wav(b) }; } };
  }

  for (const id of ["A", "B"]) paintDeckStatic(id);
  render(); caption("idle"); requestAnimationFrame(frame);
  if (location.hash === "#booth") { showView("booth"); view?.scrollIntoView(); }
})();
