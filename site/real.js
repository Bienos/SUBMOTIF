// SUBMOTIF landing page: the realistic views (ADR-085). Deck waveforms in the hero, the six feature tiles, the deck
// view and mixer of the transition explorer, and the set planner. Everything is drawn from wave.js (an example
// library of real tracks with their published tempo and key, waveforms generated from each track's beat structure, not decoded audio)
// and from the app's own transition curves, which tools/landing_graphics.py writes into the page from host/src.
// Progressive enhancement: without this file the page keeps its simpler pictures. CSP: no inline styles.
(() => {
  "use strict";
  const W = window.SMW;
  if (!W) return;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const PL = document.documentElement.lang === "pl";
  const dec = (v, d) => (PL ? v.toFixed(d).replace(".", ",") : v.toFixed(d));
  const T = PL ? {
    deck: "Deck", bars: "taktów", playing: "Gra", cued: "Cue", master: "Master", bar: "takt", of: "z", tr: "Przejście", none: "Gra jeden utwór",
    folder: "~/Muzyka/Techno", tracks: "utworów", analysed: "przeanalizowanych", analysing: "analiza…",
    h: { n: "#", track: "Utwór", bpm: "BPM", key: "Tonacja", en: "Energia", time: "Czas" },
    adj: "sąsiednia", same: "ta sama", rel: "względna", diag: "po przekątnej", far: "odległa", tempo: "tempo",
    preview: "Odsłuchaj", keep: "Zostaw", other: "Inny styl", eqLegend: ["Niskie: stopa i bas", "Średnie", "Wysokie: hi-haty", "Usunięte przez EQ i suwak"],
    night: "Energia", lock: (n, k) => `Wersja ${n} · zablokowane: ${k}`, new: "NOWY", loop: "Pętla", lowcut: "bez dołu",
    render: "Eksport miksu", file: "Plik", fmt: "Format", len: "Długość", rendering: (a, b) => `Renderowanie ${a} z ${b}`, sheet: "Arkusz z czasami (fragment)",
    at: "start", ex: "Przykładowa biblioteka", tempoNote: "do tempa mastera",
    knobs: ["WYS", "ŚR", "NIS"], level: "Poziom",
  } : {
    deck: "Deck", bars: "bars", playing: "Playing", cued: "Cued", master: "Master", bar: "bar", of: "of", tr: "Transition", none: "One track playing",
    folder: "~/Music/Techno", tracks: "tracks", analysed: "analysed", analysing: "analysing…",
    h: { n: "#", track: "Track", bpm: "BPM", key: "Key", en: "Energy", time: "Time" },
    adj: "adjacent", same: "same key", rel: "relative", diag: "diagonal", far: "distant", tempo: "tempo",
    preview: "Preview", keep: "Keep", other: "Try another", eqLegend: ["Low: kick and bass", "Mid", "High: hats and cymbals", "Removed by the EQ and fader"],
    night: "Energy", lock: (n, k) => `Version ${n} · ${k} locked`, new: "NEW", loop: "Loop", lowcut: "low cut",
    render: "Render set", file: "File", fmt: "Format", len: "Length", rendering: (a, b) => `Rendering ${a} of ${b}`, sheet: "Cue sheet (excerpt)",
    at: "start", ex: "Example library", tempoNote: "to the master tempo",
    knobs: ["HI", "MID", "LOW"], level: "Level",
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const keyRel = (a, b) => {
    const pa = /^(\d+)([AB])$/.exec(a), pb = /^(\d+)([AB])$/.exec(b);
    const d0 = (((+pa[1] - +pb[1]) % 12) + 12) % 12, d = Math.min(d0, 12 - d0), same = pa[2] === pb[2];
    return d === 0 && same ? "same" : d === 1 && same ? "adj" : d === 0 ? "rel" : d === 1 ? "diag" : "far";
  };
  const hms = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`; };
  // The app's own transition automation, as tools/landing_graphics.py drew it from host/src/transitions.rs.
  const recipes = (() => {
    const out = {};
    for (const p of $$("#explorer .ex-panel")) {
      const st = $(".stage", p);
      if (st) out[p.dataset.recipe] = { name: $("h3", p)?.textContent || p.dataset.recipe, bars: Number(st.dataset.bars), c: JSON.parse(st.dataset.curves) };
    }
    return out;
  })();
  const level = (pts, t) => {
    if (!pts) return 1;
    if (t <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return x1 === x0 ? y1 : y0 + ((y1 - y0) * (t - x0)) / (x1 - x0); }
    return pts[pts.length - 1][1];
  };
  const gainsAt = (rc, deck, t) => ({ lo: level(rc.c[deck].lo, t), mid: level(rc.c[deck].mid, t), hi: level(rc.c[deck].hi, t) });
  const db = (v) => (v < 0.003 ? "−∞" : `${v >= 0.9995 ? "0" : (20 * Math.log10(v)).toFixed(0).replace("-", "−")}`);
  const onVisible = (el, fn, th = 0.25) => {
    if (!("IntersectionObserver" in window)) { fn(); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { threshold: th });
    io.observe(el);
  };

  // ============================================================================================ hero: platter ring
  // Replaces the rotating words: the strobe dots of a turntable platter, four rows, very faint.
  (function platter() {
    const host = $(".orbit");
    if (!host) return;
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 200 200"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
    [[97, 180, 0.7], [93.5, 186, 0.65], [90, 192, 0.6], [86.5, 198, 0.55]].forEach(([r, n, s]) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, c = document.createElementNS(NS, "circle");
        c.setAttribute("cx", (100 + r * Math.cos(a)).toFixed(2)); c.setAttribute("cy", (100 + r * Math.sin(a)).toFixed(2)); c.setAttribute("r", String(s));
        svg.append(c);
      }
    });
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2, l = document.createElementNS(NS, "line"), r0 = i % 10 ? 80.5 : 78.5;
      l.setAttribute("x1", (100 + r0 * Math.cos(a)).toFixed(2)); l.setAttribute("y1", (100 + r0 * Math.sin(a)).toFixed(2));
      l.setAttribute("x2", (100 + 82.5 * Math.cos(a)).toFixed(2)); l.setAttribute("y2", (100 + 82.5 * Math.sin(a)).toFixed(2));
      svg.append(l);
    }
    host.replaceChildren(svg);
    host.classList.add("platter");
  })();

  // ============================================================================================ hero: two decks
  // A set from the example library mixing itself: each track gets a deck, plays 16 bars on its own, then hands over to
  // the next with the app's bass-exchange curves. The waveforms scroll past a fixed playhead at the master tempo, as in
  // DJ software; colour shows what you hear after the EQ and fader, faint grey what they removed.
  (function heroDecks() {
    const host = $(".schematic .decks");
    const rc = recipes.bass_swap;
    if (!host || !rc) return;
    const ORDER = [7, 9, 12, 11, 14, 19, 23, 22];
    const BPM = 128, OV = rc.bars, SOLO = 16, CYCLE = SOLO + OV, LEAD = 0;
    const plan = ORDER.map((id, i) => {
      const meta = W.byId(id);
      return { meta, start: i * CYCLE * 4, tr: W.render(meta, [["intro", OV / 2], ["groove", OV / 2], ["main", SOLO], ["outro", OV]]) };
    });
    const LOOP = plan.length * CYCLE * 4;
    host.innerHTML = ["a", "b"].map((d) => `<div class="dk dk-${d}"><div class="dk-info"><span class="dk-l">${d.toUpperCase()}</span>
      <div class="dk-t"><b></b><span></span></div><div class="dk-n"><span class="dk-bpm"></span><span class="dk-key"></span><span class="dk-rem"></span></div>
      <div class="dk-eq"><i data-b="hi"><s></s></i><i data-b="mid"><s></s></i><i data-b="lo"><s></s></i><em class="dk-st"></em></div><canvas class="dk-ov"></canvas></div>
      <canvas class="dk-wave"></canvas></div>`).join("") +
      `<div class="dk-bar"><span class="dk-m">${T.master} <b>128.00 BPM</b></span><span class="dk-tr"></span><span class="dk-prog"><i><s></s></i></span></div>`;
    host.hidden = false;
    host.parentElement.classList.add("live");
    const lanes = ["a", "b"].map((d) => {
      const el = $(`.dk-${d}`, host);
      return { el, cv: $(".dk-wave", el), ov: $(".dk-ov", el), t: $(".dk-t b", el), a: $(".dk-t span", el), bpm: $(".dk-bpm", el), key: $(".dk-key", el), rem: $(".dk-rem", el), st: $(".dk-st", el),
        eq: Object.fromEntries($$(".dk-eq i", el).map((i) => [i.dataset.b, $("s", i)])), cur: null };
    });
    const trEl = $(".dk-tr", host), progEl = $(".dk-prog", host);
    // Which plan entry sits on each deck at global beat g: entry i plays on deck i % 2.
    const onDeck = (d, g) => {
      let best = null;
      for (let i = d; i < plan.length; i += 2) {
        const p = plan[i], end = p.start + p.tr.beats;
        if (g < end) { best = p; break; }
      }
      return best || plan[d];
    };
    const gainFor = (p, g) => {
      const local = g - p.start;
      if (local < 0) return { lo: 0, mid: 0, hi: 0 };
      if (local < OV * 4) return gainsAt(rc, "B", local / (OV * 4));
      const outStart = (OV + SOLO) * 4;
      if (local >= outStart) return gainsAt(rc, "A", Math.min(1, (local - outStart) / (OV * 4)));
      return { lo: 1, mid: 1, hi: 1 };
    };
    let t0 = performance.now(), running = false, raf = 0, last = 0, startBeat = 6 * 4;
    function frame(now) {
      if (running) raf = requestAnimationFrame(frame);
      if (now - last < 33 && running) return; // 30 frames a second is plenty for a scrolling waveform
      last = now;
      const g = (startBeat + ((now - t0) / 1000) * (BPM / 60)) % LOOP;
      const VIS = 40, HEAD = 0.32; // beats visible, playhead position
      let mixing = null;
      lanes.forEach((ln, d) => {
        const p = onDeck(d, g), local = g - p.start, playing = local >= 0;
        const [w, h, ctx] = W.fit(ln.cv);
        ctx.clearRect(0, 0, w, h);
        const pos = playing ? local : 0; // a cued deck waits at its first beat
        const b0 = pos - VIS * HEAD, b1 = b0 + VIS;
        W.grid(ctx, 0, 0, w, h, b0, b1, { label: 4 });
        // drawn as DJ software draws it: the whole waveform, dimmed while the channel is down
        const gn0 = gainFor(p, g), vol = playing ? Math.max(gn0.lo, gn0.mid, gn0.hi) : 0;
        W.draw(ctx, p.tr, 0, 6, w, h - 10, b0, b1, { alpha: 0.4 + 0.6 * vol });
        const hx = Math.round(w * HEAD);
        ctx.fillStyle = playing ? "#c9fa36" : "rgba(233,235,228,.6)"; ctx.fillRect(hx - 1, 0, 2, h);
        if (!playing) { ctx.fillStyle = "#ff9d4d"; ctx.beginPath(); ctx.moveTo(hx - 6, 0); ctx.lineTo(hx + 6, 0); ctx.lineTo(hx, 8); ctx.fill(); }
        if (ln.cur !== p) {
          ln.cur = p; ln.t.textContent = p.meta.t; ln.a.textContent = p.meta.a; ln.key.textContent = p.meta.key;
          const pct = ((BPM / p.meta.bpm - 1) * 100);
          ln.bpm.textContent = `${dec(BPM, 2)} BPM (${pct >= 0 ? "+" : "−"}${dec(Math.abs(pct), 1)}%)`;
          const [ow, oh, octx] = W.fit(ln.ov); octx.clearRect(0, 0, ow, oh); W.draw(octx, W.render(p.meta), 0, 0, ow, oh, 0, W.render(p.meta).beats, {});
        }
        const fullBeats = (p.meta.len / 60) * p.meta.bpm, frac = Math.min(1, pos / fullBeats);
        ln.el.style.setProperty("--pos", frac.toFixed(4));
        ln.rem.textContent = `−${hms((fullBeats - pos) * 60 / BPM)}`;
        ln.st.textContent = playing ? T.playing : T.cued;
        ln.el.classList.toggle("cued", !playing);
        const gn = gainFor(p, g);
        for (const b of ["hi", "mid", "lo"]) ln.eq[b].style.setProperty("--v", gn[b].toFixed(3));
        const outStart = (OV + SOLO) * 4;
        if (playing && local < OV * 4 && p !== plan[0]) mixing = { p: local / (OV * 4) };
        if (playing && local >= outStart && local < outStart + OV * 4) mixing = { p: (local - outStart) / (OV * 4) };
      });
      if (mixing) {
        const bar = Math.min(OV, Math.floor(mixing.p * OV) + 1);
        trEl.textContent = `${T.tr}: ${rc.name} · ${T.bar} ${bar} ${T.of} ${OV}`;
        progEl.style.setProperty("--p", mixing.p.toFixed(3)); progEl.classList.add("on");
      } else { trEl.textContent = T.none; progEl.classList.remove("on"); }
    }
    const start = () => { if (running || reduce.matches || document.hidden) return; running = true; raf = requestAnimationFrame(frame); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };
    if (reduce.matches) startBeat = (CYCLE + SOLO + OV / 2) * 4; // a still frame in the middle of a handover
    frame(performance.now());
    if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop())).observe(host);
    else start();
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
    window.addEventListener("resize", () => { lanes.forEach((l) => (l.cur = null)); frame(performance.now()); }, { passive: true });
  })();

  // ============================================================================================ feature tiles
  (function scenes() {
    const tile = (v) => { const el = $(`.viz-${v}`); if (!el) return null; el.classList.add("real", "rich"); return el; };
    const drawOv = (cv, meta, o) => { if (cv) W.overview(cv, meta, o); };

    // 1 · folder to set: a library list, analysed row by row when it scrolls into view
    const fold = tile("fold");
    if (fold) {
      const rows = [1, 3, 5, 8, 11, 16].map(W.byId);
      fold.innerHTML = `<div class="lb-top"><span class="lb-path">${T.folder}</span><span class="lb-cnt"><b>248</b> ${T.tracks} · <b class="lb-n">236</b> ${T.analysed}</span></div>
        <div class="lb-h"><span></span><span>${T.h.track}</span><span>${T.h.bpm}</span><span>${T.h.key}</span><span>${T.h.en}</span><span>${T.h.time}</span></div>` +
        rows.map((x) => `<div class="lb-r"><canvas class="lb-w"></canvas><span class="lb-t"><b>${esc(x.t)}</b><small>${esc(x.a)}</small></span>
          <span class="lb-v" data-v="${dec(x.bpm, 2)}"></span><span class="lb-v lb-k" data-v="${x.key}"></span><span class="lb-e"><s data-e="${x.e}"></s></span><span class="lb-v" data-v="${W.mmss(x.len)}"></span></div>`).join("");
      const rws = $$(".lb-r", fold);
      rws.forEach((r, i) => { drawOv($("canvas", r), rows[i], {}); const s = $(".lb-e s", r); s.style.setProperty("--e", String(Number(s.dataset.e) / 10)); });
      const fill = (r) => { $$(".lb-v", r).forEach((v) => (v.textContent = v.dataset.v)); r.classList.add("done"); };
      if (reduce.matches) rws.forEach(fill);
      else {
        rws.forEach((r) => { $$(".lb-v", r).forEach((v) => (v.textContent = "")); r.classList.add("wait"); });
        onVisible(fold, () => rws.forEach((r, i) => setTimeout(() => { r.classList.remove("wait"); r.classList.add("busy"); setTimeout(() => { r.classList.remove("busy"); fill(r); $(".lb-n", fold).textContent = String(236 + i + 1); }, 420); }, 300 + i * 360)));
      }
    }

    // 2 · hear a transition: the two tracks around a bass exchange, as the transition lab shows them
    const hear = tile("hear");
    const rc = recipes.bass_swap;
    if (hear && rc) {
      const A = W.byId(7), B = W.byId(9), n = rc.bars, lead = 4, tail = 4, total = (lead + n + tail) * 4;
      const ta = W.render(A, [["main", lead + n / 2], ["outro", n / 2 + tail]]), tb = W.render(B, [["intro", n / 2], ["groove", n / 2 + tail]]);
      const pct = (A.bpm / B.bpm - 1) * 100;
      hear.innerHTML = `<div class="tx-top"><span class="tx-pair"><i class="ca">A</i>${esc(A.t)} <em>→</em> <i class="cb">B</i>${esc(B.t)}</span></div>
        <div class="tx-meta"><span class="tx-m">${esc(rc.name)} · ${n} ${T.bars}</span><span>${A.key} → ${B.key} ${T[keyRel(A.key, B.key)]}</span><span>${T.tempo} ${pct >= 0 ? "+" : "−"}${dec(Math.abs(pct), 1)}%</span></div>
        <canvas class="tx-cv"></canvas><div class="tx-btns"><span class="b1">▶ ${T.preview}</span><span>${T.keep}</span><span>${T.other}</span></div>`;
      const cv = $(".tx-cv", hear);
      const paint = () => {
        const [w, h, ctx] = W.fit(cv); ctx.clearRect(0, 0, w, h);
        const lane = (h - 6) / 2;
        const x0 = (lead / (lead + n + tail)) * w, x1 = ((lead + n) / (lead + n + tail)) * w;
        ctx.fillStyle = "rgba(201,250,54,.06)"; ctx.fillRect(x0, 0, x1 - x0, h);
        W.grid(ctx, 0, 0, w, h, 0, total, {});
        const gA = (b) => { const t = (b - lead * 4) / (n * 4); return t < 0 ? { lo: 1, mid: 1, hi: 1 } : gainsAt(rc, "A", Math.min(1, t)); };
        const gB = (b) => { const t = (b - lead * 4) / (n * 4); return t < 0 ? { lo: 0, mid: 0, hi: 0 } : gainsAt(rc, "B", Math.min(1, t)); };
        W.draw(ctx, ta, 0, 0, w, lane, 0, total, { gain: gA, ghost: true });
        W.draw(ctx, tb, 0, lane + 6, w, lane, -lead * 4, total - lead * 4, { gain: (b) => gB(b + lead * 4), ghost: true });
        ctx.fillStyle = "rgba(201,250,54,.7)"; ctx.fillRect(Math.round(x0), 0, 1, h); ctx.fillRect(Math.round(x1), 0, 1, h);
        const sw = x0 + (x1 - x0) / 2; ctx.setLineDash([3, 3]); ctx.strokeStyle = "rgba(233,235,228,.5)"; ctx.beginPath(); ctx.moveTo(sw, 0); ctx.lineTo(sw, h); ctx.stroke(); ctx.setLineDash([]);
      };
      paint(); window.addEventListener("resize", paint, { passive: true });
    }

    // 3 · energy of the night: a four-hour set, track by track, inside the warm-up-to-peak corridor
    const arc = tile("arc");
    if (arc) {
      const ids = [1, 3, 2, 4, 5, 6, 7, 8, 9, 10, 12, 11, 13, 14, 16, 15, 17, 18, 20, 21, 23, 24];
      arc.innerHTML = `<canvas class="en-cv"></canvas><div class="en-x"><span>23:00</span><span>00:00</span><span>01:00</span><span>02:00</span><span>03:00</span></div><span class="en-y">${T.night}</span>`;
      const cv = $(".en-cv", arc);
      const paint = () => {
        const [w, h, ctx] = W.fit(cv); ctx.clearRect(0, 0, w, h);
        const Y = (e) => h - 8 - (e / 10) * (h - 16), N = ids.length;
        ctx.fillStyle = "rgba(201,250,54,.07)"; ctx.strokeStyle = "rgba(201,250,54,.35)"; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(0, Y(1)); ctx.lineTo(w * 0.7, Y(5.6)); ctx.lineTo(w, Y(7.6)); ctx.lineTo(w, Y(10)); ctx.lineTo(w * 0.7, Y(9.4)); ctx.lineTo(0, Y(4.8)); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
        for (let i = 1; i < 4; i++) { ctx.fillStyle = "rgba(233,235,228,.06)"; ctx.fillRect(Math.round((w * i) / 4), 0, 1, h); }
        const pts = ids.map((id, i) => [((i + 0.5) / N) * w, Y(W.byId(id).e)]);
        ctx.strokeStyle = "rgba(233,235,228,.55)"; ctx.lineWidth = 1.5; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
        const bw = w / N - 3;
        pts.forEach(([x, y], i) => { const g = ctx.createLinearGradient(0, h, 0, 0); g.addColorStop(0, "#2c6cff"); g.addColorStop(0.55, "#ffa63d"); g.addColorStop(1, "#f6f3ea");
          ctx.fillStyle = g; ctx.globalAlpha = 0.18; ctx.fillRect(x - bw / 2, y, bw, h - y); ctx.globalAlpha = 1;
          ctx.fillStyle = i % 2 ? "#ffcb78" : "#9ebeff"; ctx.fillRect(x - bw / 2, y - 2, bw, 4); });
        ctx.font = "600 10px system-ui, sans-serif"; ctx.fillStyle = "rgba(233,235,228,.8)";
        [[0, 1], [6, 7], [13, 14], [N - 1, 24]].forEach(([i, id]) => { const [x, y] = pts[i]; const s = W.byId(id).t; const tw = ctx.measureText(s).width; ctx.fillText(s, Math.min(w - tw - 2, Math.max(2, x - tw / 2)), y - 8); });
      };
      paint(); window.addEventListener("resize", paint, { passive: true });
    }

    // 4 · keep what you love: version 4 of a set, two tracks locked, the open slots refilled
    const lock = tile("lock");
    if (lock) {
      const rows = [[1, 1, 0], [3, 0, 1, 2], [8, 1, 0], [10, 0, 1, 6], [12, 0, 1, 9]];
      let t = 0;
      lock.innerHTML = `<div class="sl-top"><span>${T.lock(4, 2)}</span><span class="sl-v"><i>v1</i><i>v2</i><i>v3</i><i class="on">v4</i></span></div>` + rows.map(([id, locked, fresh, old], i) => {
        const x = W.byId(id), s = hms(t); t += x.len - 30;
        return `<div class="sl-r${locked ? " locked" : ""}${fresh ? " fresh" : ""}"><span class="sl-n">${i + 1}</span><span class="sl-s">${s}</span><span class="sl-t"><b>${esc(x.t)}</b> <small>${esc(x.a)}${old ? ` <del>${esc(W.byId(old).t)}</del>` : ""}</small></span>${fresh ? `<em>${T.new}</em>` : "<em></em>"}<span class="sl-b">${dec(x.bpm, 0)}</span><span class="sl-k">${x.key}</span><i class="sl-l" aria-hidden="true"></i></div>`;
      }).join("");
    }

    // 5 · four decks: two main tracks handing over, two low-cut loops on decks 3 and 4
    const layer = tile("layer");
    const rcb = recipes.blend || rc;
    if (layer && rc) {
      const lanes = [[7, "main"], [9, "in"], [14, "loop"], [2, "tex"]];
      layer.innerHTML = lanes.map(([id, k], i) => `<div class="fd fd-${i + 1}"><span class="fd-n">${i + 1}</span><span class="fd-t">${k === "loop" || k === "tex" ? `<em>${T.loop}</em> ` : ""}${esc(W.byId(id).t)}${k === "loop" || k === "tex" ? ` <small>${T.lowcut}</small>` : ""}</span><canvas></canvas></div>`).join("");
      const paint = () => {
        const VIS = 64;
        $$(".fd", layer).forEach((el, i) => {
          const cv = $("canvas", el), [w, h, ctx] = W.fit(cv); ctx.clearRect(0, 0, w, h);
          const [id, k] = lanes[i], meta = W.byId(id);
          W.grid(ctx, 0, 0, w, h, 0, VIS, {});
          if (k === "main") { const tr = W.render(meta, [["main", 8], ["outro", 16]]); W.draw(ctx, tr, 0, 1, w, h - 2, 0, VIS, { gain: (b) => (b < 24 ? { lo: 1, mid: 1, hi: 1 } : gainsAt(rcb, "A", Math.min(1, (b - 24) / 40))), ghost: true }); }
          else if (k === "in") { const tr = W.render(meta, [["intro", 8], ["groove", 16]]); W.draw(ctx, tr, 0, 1, w, h - 2, -24, VIS - 24, { gain: (b) => gainsAt(rcb, "B", Math.min(1, Math.max(0, b / 40))), ghost: true }); }
          else {
            const tr = W.render(meta, [[k === "loop" ? "intro" : "break", 1]]), L = 16, from = k === "loop" ? 8 : 28, reps = k === "loop" ? 3 : 2;
            for (let r = 0; r < reps; r++) {
              const xa = ((from + r * L) / VIS) * w, xb = ((from + (r + 1) * L) / VIS) * w;
              ctx.fillStyle = "rgba(233,235,228,.05)"; ctx.fillRect(xa, 0, xb - xa, h);
              W.draw(ctx, tr, xa, 1, xb - xa, h - 2, 0, L, { gain: () => ({ lo: 0.04, mid: 0.85, hi: 1 }) });
              ctx.fillStyle = "rgba(201,250,54,.6)"; ctx.fillRect(Math.round(xa), 0, 1, h);
            }
          }
          ctx.fillStyle = "#c9fa36"; ctx.fillRect(Math.round(w * 0.47), 0, 1.5, h);
        });
      };
      paint(); window.addEventListener("resize", paint, { passive: true });
    }

    // 6 · rehearse, then export: the render dialog, and the start of the cue sheet the app writes
    const take = tile("take");
    if (take) {
      const set = [1, 3, 6, 8, 10];
      let t = 0;
      const lines = set.map((id, i) => { const x = W.byId(id), l = `${String(i + 1).padStart(2, " ")}. ${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor(t / 60) % 60).padStart(2, "0")}:${String(Math.floor(t) % 60).padStart(2, "0")}  ${x.t}  [${((128 / x.bpm - 1) * 100 >= 0 ? "+" : "-")}${Math.abs((128 / x.bpm - 1) * 100).toFixed(1)}%]`; t += x.len - 30; return l; });
      take.innerHTML = `<div class="rx-d"><div class="rx-h"><b>${T.render}</b><span>Friday warm-up</span></div>
        <dl><div><dt>${T.file}</dt><dd>Friday warm-up.wav</dd></div><div><dt>${T.fmt}</dt><dd>WAV · 24-bit · 48 kHz</dd></div><div><dt>${T.len}</dt><dd>1:58:12 · 2.04 GB</dd></div></dl>
        <div class="rx-p"><i><s></s></i><span>${T.rendering("1:15:40", "1:58:12")}</span></div></div>
        <div class="rx-cue"><small>${T.sheet}</small><pre>${esc(lines.slice(0, 4).join("\n"))}</pre></div>`;
    }
  })();

  // ============================================================================================ explorer deck view
  // The transition explorer's curves applied to two real-looking tracks, with the mixer state at the playhead.
  (function explorerDecks() {
    const root = $("#explorer");
    if (!root || !Object.keys(recipes).length) return;
    const A = W.byId(7), B = W.byId(9);
    const view = document.createElement("div");
    view.className = "xd";
    view.setAttribute("aria-hidden", "true");
    const pct = (A.bpm / B.bpm - 1) * 100;
    view.innerHTML = `<div class="xd-lanes">
      <div class="xd-h a"><i>A</i><b>${esc(A.t)}</b><span>${esc(A.a)} · ${dec(A.bpm, 2)} BPM · ${A.key}</span></div><canvas class="xd-a"></canvas>
      <div class="xd-h b"><i>B</i><b>${esc(B.t)}</b><span>${esc(B.a)} · ${dec(B.bpm, 2)} BPM → ${dec(A.bpm, 2)} (${pct >= 0 ? "+" : "−"}${dec(Math.abs(pct), 1)}%) · ${B.key}</span></div><canvas class="xd-b"></canvas>
      <div class="xd-x"></div></div>
      <div class="xd-mix">${["a", "b"].map((d) => `<div class="xd-ch ${d}"><b>${d.toUpperCase()}</b>${T.knobs.map((k, i) => `<span class="kn" data-b="${["hi", "mid", "lo"][i]}"><i></i><small>${k}</small><em></em></span>`).join("")}<span class="mt"><s></s></span></div>`).join("")}</div>`;
    const legend = document.createElement("ul");
    legend.className = "xd-legend";
    legend.setAttribute("aria-hidden", "true");
    legend.innerHTML = T.eqLegend.map((t, i) => `<li><i class="sw${i}"></i>${t}</li>`).join("");
    const stages = $(".ex-stages", root);
    stages.prepend(legend);
    root.classList.add("xd-on");
    const cvA = $(".xd-a", view), cvB = $(".xd-b", view), axis = $(".xd-x", view);
    const cache = new Map();
    const tracksFor = (n) => {
      if (!cache.has(n)) cache.set(n, [W.render(A, [["main", 4 + Math.ceil(n / 2)], ["outro", Math.floor(n / 2) + 4]]), W.render(B, [["intro", 4 + Math.ceil(n / 2)], ["groove", Math.floor(n / 2) + 4]])]);
      return cache.get(n);
    };
    let cur = null, lastKey = "";
    const LEAD = 4, TAIL = 4;
    function paint(slug, p) {
      const rc = recipes[slug]; if (!rc) return;
      const panel = $(`.ex-panel[data-recipe="${slug}"]`, root), stage = $(".stage", panel);
      if (view.parentElement !== stage) stage.prepend(view);
      const n = rc.bars, total = (LEAD + n + TAIL) * 4, [ta, tb] = tracksFor(n);
      const tOf = (b) => (b - LEAD * 4) / (n * 4);
      const gA = (b) => { const t = tOf(b); return t < 0 ? gainsAt(rc, "A", 0) : gainsAt(rc, "A", Math.min(1, t)); };
      const gB = (b) => { const t = tOf(b); return t < 0 ? { lo: 0, mid: 0, hi: 0 } : gainsAt(rc, "B", Math.min(1, t)); };
      const key = `${slug}`;
      if (key !== lastKey) {
        axis.innerHTML = Array.from({ length: (LEAD + n + TAIL) / 4 + 1 }, (_, i) => `<span>${i * 4 - LEAD + 1 <= 0 ? "" : i * 4 - LEAD + 1}</span>`).join("");
        axis.style.setProperty("--n", String((LEAD + n + TAIL) / 4));
        lastKey = key;
      }
      const head = (LEAD + p * n) / (LEAD + n + TAIL);
      for (const [cv, tr, g, off] of [[cvA, ta, gA, 0], [cvB, tb, gB, LEAD * 4]]) {
        const [w, h, ctx] = W.fit(cv); ctx.clearRect(0, 0, w, h);
        const x0 = (LEAD / (LEAD + n + TAIL)) * w, x1 = ((LEAD + n) / (LEAD + n + TAIL)) * w;
        ctx.fillStyle = "rgba(201,250,54,.05)"; ctx.fillRect(x0, 0, x1 - x0, h);
        W.grid(ctx, 0, 0, w, h, 0, total, {});
        W.draw(ctx, tr, 0, 2, w, h - 4, -off, total - off, { gain: (b) => g(b + off), ghost: true });
        ctx.fillStyle = "rgba(201,250,54,.5)"; ctx.fillRect(Math.round(x0), 0, 1, h); ctx.fillRect(Math.round(x1), 0, 1, h);
        ctx.fillStyle = "rgba(16,17,16,.45)"; ctx.fillRect(Math.round(head * w), 0, w, h);
        ctx.fillStyle = "#c9fa36"; ctx.fillRect(Math.round(head * w) - 1, 0, 2, h);
      }
      // the mixer at the playhead
      const b = (LEAD + p * n) * 4;
      for (const [d, g, tr, off] of [["a", gA, ta, 0], ["b", gB, tb, LEAD * 4]]) {
        const gn = g(b), ch = $(`.xd-ch.${d}`, view);
        for (const band of ["hi", "mid", "lo"]) {
          const k = $(`.kn[data-b="${band}"]`, ch);
          k.style.setProperty("--a", `${(-135 + 270 * Math.sqrt(gn[band])).toFixed(1)}deg`);
          $("em", k).textContent = db(gn[band]);
          k.classList.toggle("cut", gn[band] < 0.05);
        }
        const c = Math.floor((b - off) * tr.res);
        let v = 0;
        for (let i = Math.max(0, c - 8); i < Math.min(tr.lo.length, c + 8); i++) v = Math.max(v, tr.lo[i] * gn.lo, tr.mid[i] * gn.mid, tr.hi[i] * gn.hi);
        $(".mt", ch).style.setProperty("--v", (b - off < 0 ? 0 : v).toFixed(3));
      }
    }
    root.addEventListener("sm:pos", (e) => { cur = e.detail; paint(cur.slug, cur.p); });
    window.addEventListener("resize", () => { if (cur) paint(cur.slug, cur.p); }, { passive: true });
    const first = $("input[name=recipe]:checked", root);
    paint(first ? first.value : "bass_swap", 1);
  })();

  // ============================================================================================ set planner
  // Ten slots from the example library. Picking follows the planner's idea: energy inside the chosen corridor, keys
  // that sit next to each other on the wheel, small tempo steps; locked slots never move. Every regeneration is a new
  // version you can go back to.
  (function planner() {
    const root = $(".journey");
    if (!root) return;
    const presets = JSON.parse(root.dataset.journeys);
    const N = 10, OVS = 30;
    const names = Object.fromEntries($$("#explorer .ex-panel").map((p) => [p.dataset.recipe, $("h3", p).textContent]));
    const corridorAt = (c, x) => {
      if (x <= c[0][0]) return [c[0][1], c[0][2]];
      for (let i = 1; i < c.length; i++) if (x <= c[i][0]) { const t = (x - c[i - 1][0]) / Math.max(c[i][0] - c[i - 1][0], 1e-9); return [c[i - 1][1] + t * (c[i][1] - c[i - 1][1]), c[i - 1][2] + t * (c[i][2] - c[i - 1][2])]; }
      const l = c[c.length - 1]; return [l[1], l[2]];
    };
    const rnd = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const norm = (x) => (x.e - 1) / 9;
    function pick(key, keep, seed) {
      const r = rnd(seed), out = [], used = new Set(keep.filter(Boolean).map((x) => x.id));
      for (let i = 0; i < N; i++) {
        if (keep[i]) { out.push(keep[i]); continue; }
        const [lo, hi] = corridorAt(presets[key], (i + 0.5) / N), prev = out[i - 1], next = keep[i + 1];
        let best = null, bs = -1e9;
        for (const x of W.LIB) {
          if (used.has(x.id)) continue;
          const e = norm(x), inside = e >= lo - 0.02 && e <= hi + 0.02;
          let s = inside ? 3 : -Math.min(Math.abs(e - lo), Math.abs(e - hi)) * 12;
          if (prev) { const k = keyRel(prev.key, x.key); s += { same: 1.2, adj: 1.4, rel: 1, diag: 0.2, far: -1.5 }[k]; s -= Math.max(0, Math.abs(x.bpm - prev.bpm) - 2) * 0.6; }
          if (next) { const k = keyRel(x.key, next.key); s += { same: 0.6, adj: 0.7, rel: 0.5, diag: 0, far: -0.8 }[k]; }
          s += r() * 1.6;
          if (s > bs) { bs = s; best = x; }
        }
        used.add(best.id); out.push(best);
      }
      return out;
    }
    const recipeFor = (a, b) => {
      const k = keyRel(a.key, b.key), de = b.e - a.e;
      if (Math.abs(de) >= 3) return ["breakdown", 8];
      if (k === "far" || k === "diag") return ["filter_out", 16];
      if (Math.abs(b.bpm - a.bpm) >= 3) return ["percussion_first", 16];
      if (k === "same") return ["blend", 32];
      return ["bass_swap", 16];
    };
    // UI: replace the old chart and lock pads with an energy chart and a set list
    const main = $(".jr-main", root);
    const wrap = document.createElement("div");
    wrap.className = "pl";
    wrap.innerHTML = `<div class="pl-chart"><canvas></canvas><div class="pl-y"><span>10</span><span>5</span><span>1</span></div><div class="pl-x"></div></div>
      <div class="pl-list" role="table" aria-label="${PL ? "Plan seta" : "Set plan"}"><div class="pl-hd" role="row"><span role="columnheader">${PL ? "Blokada" : "Lock"}</span><span role="columnheader">#</span><span role="columnheader">${PL ? "Start" : "Start"}</span><span role="columnheader">${T.h.track}</span><span role="columnheader">BPM</span><span role="columnheader">${T.h.key}</span><span role="columnheader">${T.h.en}</span><span role="columnheader">${PL ? "Przejście" : "Transition in"}</span></div><div class="pl-rows"></div></div>
      <div class="pl-ver"><span>${PL ? "Wersje" : "Versions"}</span><div class="pl-vs"></div></div>`;
    main.replaceWith(wrap);
    root.hidden = false;
    const rowsEl = $(".pl-rows", wrap), cv = $(".pl-chart canvas", wrap), xEl = $(".pl-x", wrap), vsEl = $(".pl-vs", wrap);
    const status = $(".jr-status", root), regen = $(".jr-regen", root), unlock = $(".jr-unlock", root), picks = $$(".jr-pick button", root);
    let key = "warm_up", seed = 3, locked = new Set([0, 1]), fresh = new Set();
    let versions = [{ key, set: pick(key, Array(N).fill(null), seed) }], vi = 0;
    const set = () => versions[vi].set;
    function paintChart() {
      const [w, h, ctx] = W.fit(cv); ctx.clearRect(0, 0, w, h);
      const Y = (e) => h - 10 - e * (h - 20), s = set();
      const c = presets[key];
      ctx.fillStyle = "rgba(201,250,54,.07)"; ctx.strokeStyle = "rgba(201,250,54,.4)"; ctx.setLineDash([5, 5]); ctx.beginPath();
      for (let i = 0; i <= 60; i++) { const [, hi] = corridorAt(c, i / 60); i ? ctx.lineTo((i / 60) * w, Y(hi)) : ctx.moveTo(0, Y(hi)); }
      for (let i = 60; i >= 0; i--) { const [lo] = corridorAt(c, i / 60); ctx.lineTo((i / 60) * w, Y(lo)); }
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      for (let i = 1; i < 4; i++) { ctx.fillStyle = "rgba(233,235,228,.06)"; ctx.fillRect(Math.round((w * i) / 4), 0, 1, h); }
      const bw = w / N;
      const pts = s.map((x, i) => [(i + 0.5) * bw, Y(norm(x))]);
      ctx.strokeStyle = "rgba(233,235,228,.5)"; ctx.lineWidth = 1.5; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      s.forEach((x, i) => {
        const [px, py] = pts[i], tr = W.render(x, [["main", 4]]);
        const cw = bw - 10, ch = 26;
        ctx.fillStyle = "rgba(10,11,10,.92)"; ctx.fillRect(px - cw / 2, py - ch / 2, cw, ch);
        W.draw(ctx, tr, px - cw / 2 + 2, py - ch / 2 + 2, cw - 4, ch - 4, 0, 16, {});
        ctx.lineWidth = locked.has(i) ? 2 : 1; ctx.strokeStyle = locked.has(i) ? "#c9fa36" : fresh.has(i) ? "rgba(255,203,120,.9)" : "rgba(233,235,228,.28)";
        ctx.strokeRect(px - cw / 2 + 0.5, py - ch / 2 + 0.5, cw - 1, ch - 1);
      });
    }
    function paintRows() {
      const s = set(); let t = 0;
      rowsEl.innerHTML = s.map((x, i) => {
        const tin = i ? recipeFor(s[i - 1], x) : null, st = hms(t); t += x.len - OVS;
        const on = locked.has(i);
        return `<div class="pl-r${on ? " locked" : ""}${fresh.has(i) ? " fresh" : ""}" role="row"><span role="cell"><button type="button" class="pl-lk" aria-pressed="${on}" aria-label="${esc(PL ? `Zablokuj: ${x.t}` : `Lock ${x.t}`)}"><i aria-hidden="true"></i></button></span>
          <span role="cell" class="pl-n">${i + 1}</span><span role="cell" class="pl-s">${st}</span><span role="cell" class="pl-t"><b>${esc(x.t)}</b><small>${esc(x.a)}</small></span>
          <span role="cell" class="pl-b">${dec(x.bpm, 2)}</span><span role="cell" class="pl-k">${x.key}</span><span role="cell" class="pl-e"><s></s><small>${x.e}</small></span>
          <span role="cell" class="pl-tr">${tin ? `${esc(names[tin[0]] || tin[0])} · ${tin[1]}` : `<em>${PL ? "otwarcie" : "opening"}</em>`}</span></div>`;
      }).join("");
      $$(".pl-r", rowsEl).forEach((r, i) => {
        $(".pl-e s", r).style.setProperty("--e", String(s[i].e / 10));
        $(".pl-lk", r).addEventListener("click", () => { locked.has(i) ? locked.delete(i) : locked.add(i); fresh.clear(); refresh(); });
      });
      const total = s.reduce((a, x) => a + x.len - OVS, OVS);
      xEl.innerHTML = [0, 0.25, 0.5, 0.75, 1].map((f) => `<span>${hms(total * f)}</span>`).join("");
      vsEl.innerHTML = versions.map((v, i) => `<button type="button" aria-pressed="${i === vi}">v${i + 1}</button>`).join("");
      $$("button", vsEl).forEach((b, i) => b.addEventListener("click", () => { vi = i; key = versions[i].key; fresh.clear(); syncPicks(); refresh(); }));
    }
    function refresh(why) {
      paintRows(); paintChart();
      const n = locked.size;
      regen.disabled = n === N; unlock.disabled = n === 0;
      const total = set().reduce((a, x) => a + x.len - OVS, OVS);
      const head = PL ? `Wersja ${vi + 1}: ${N} utworów, ${hms(total)}. ` : `Version ${vi + 1}: ${N} tracks, ${hms(total)}. `;
      status.textContent = head + (why === "regen" ? (PL ? `Zastąpiono ${fresh.size}, zablokowane (${n}) bez zmian.` : `${fresh.size} replaced, ${n} locked ${n === 1 ? "track" : "tracks"} kept exactly where ${n === 1 ? "it was" : "they were"}.`)
        : n === 0 ? (PL ? "Nic nie jest zablokowane: ponowne generowanie zmieni wszystko." : "Nothing locked: regenerating replaces every track.")
        : (PL ? `Zablokowane: ${n}. Ponowne generowanie zastąpi pozostałe (${N - n}).` : `${n} locked. Regenerating replaces the other ${N - n}.`));
    }
    const syncPicks = () => picks.forEach((b) => { const on = b.dataset.journey === key; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; });
    function regenerate() {
      const keep = set().map((x, i) => (locked.has(i) ? x : null));
      seed += 17;
      const next = pick(key, keep, seed);
      fresh = new Set(next.map((x, i) => (!locked.has(i) && x !== set()[i] ? i : -1)).filter((i) => i >= 0));
      versions = versions.slice(0, vi + 1); versions.push({ key, set: next }); vi = versions.length - 1;
      if (versions.length > 6) { versions.shift(); vi--; }
      refresh("regen");
    }
    regen.addEventListener("click", regenerate);
    unlock.addEventListener("click", () => { locked.clear(); fresh.clear(); refresh(); });
    picks.forEach((b, i) => {
      b.addEventListener("click", () => { key = b.dataset.journey; syncPicks(); regenerate(); });
      b.addEventListener("keydown", (e) => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
        e.preventDefault(); const nb = picks[(i + d + picks.length) % picks.length]; key = nb.dataset.journey; syncPicks(); nb.focus(); regenerate();
      });
    });
    syncPicks(); refresh();
    window.addEventListener("resize", paintChart, { passive: true });
  })();
})();
