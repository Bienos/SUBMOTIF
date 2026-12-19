// Interactions for the landing page demonstrations. All of it is progressive enhancement: the handover explorer
// already switches recipes with CSS alone, and every demonstration says it is an illustration, not the app.
// No inline styles or scripts are used (the page's CSP forbids them); positions are set through attributes or the CSSOM.
(() => {
  "use strict";
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const SVGNS = "http://www.w3.org/2000/svg";
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const LANG = document.documentElement.lang === "pl" ? "pl" : "en";
  const dec = (v, d) => (LANG === "pl" ? v.toFixed(d).replace(".", ",") : v.toFixed(d));
  const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${LANG === "pl" ? "i" : "and"} ${xs[xs.length - 1]}`);
  // Every word the script adds to the page. The page itself (and the generated regions) carry the rest, per language.
  const I = {
    en: {
      play: "Play", pause: "Pause", replay: "Replay",
      readout: (x, n, v) => `${x} of ${n} bars. High: A ${v.hi[0]}%, B ${v.hi[1]}%. Mid: A ${v.mid[0]}%, B ${v.mid[1]}%. Low: A ${v.lo[0]}%, B ${v.lo[1]}%.`,
      names: {
        "1A": "G♯ minor", "2A": "D♯ minor", "3A": "A♯ minor", "4A": "F minor", "5A": "C minor", "6A": "G minor",
        "7A": "D minor", "8A": "A minor", "9A": "E minor", "10A": "B minor", "11A": "F♯ minor", "12A": "C♯ minor",
        "1B": "B major", "2B": "F♯ major", "3B": "D♭ major", "4B": "A♭ major", "5B": "E♭ major", "6B": "B♭ major",
        "7B": "F major", "8B": "C major", "9B": "G major", "10B": "D major", "11B": "A major", "12B": "E major",
      },
      rel: {
        same: ["Same key", "no tonal risk."],
        adjacent: ["Adjacent", "one step around the wheel, so almost every note is shared. Low tonal risk."],
        relative: ["Relative", "a major key and its relative minor use the same notes. Low tonal risk."],
        diagonal: ["Diagonal", "one step around, in the other mode. Medium tonal risk."],
        distant: ["Distant", "further apart than that, so many notes differ. High tonal risk."],
      },
      keyLabel: "Track B key", keyFixed: (id, name) => `Track A is fixed at ${id}, ${name}.`, keyPair: (a, b) => `${a} and ${b}`,
      timeCap: "The last four beats of the overlap, zoomed in. The gap is drawn at 1 px per ms so you can see it.",
      a: "Track A", b: "Track B",
      driftCap: "How far apart the beats drift over the 16 bars. The dashed line is 10 ms, the point where the check gives its worst score.",
      bar1: "bar 1", bar16: "bar 16", tempoLabel: "Tempo mismatch between the grids: ",
      verdictMax: "At 10 ms or more, the timing check scores this as the worst case.", verdictPct: (n) => `That is ${n}% of the way to the worst case.`,
      timeOut: (bpm, ms, verdict) => [`Track B at ${bpm} BPM. The beats drift apart by up to `, `${ms} ms`, ` (95th percentile over the overlap). ${verdict}`],
      specCap: "Loudness in each of 24 bands, lowest pitch on the left. The two leftmost bands, under 200 Hz, count double.",
      clashes: "Band clashes", low: "low", mid: "mid", high: "high", cut: "Cut B's bass", uncut: "Put B's bass back",
      specOut: (score, n, bands, cut) => ["Band collision ", score, ` on the model's 0 to 1 scale. ${n} of ${bands} bands ${n === 1 ? "clashes" : "clash"}${cut ? ", none of them under 200 Hz" : ""}.`],
      trackLock: (i, on) => `Track ${i}, ${on ? "locked" : "unlocked"}`,
      none: "Nothing is locked. Lock the tracks you like, then regenerate.", all: "Everything is locked, so there is nothing to regenerate.",
      some: (n, rest) => `${n} locked. Regenerating replaces the other ${rest}.`, regen: (rest, n) => `Regenerated: ${rest} replaced, ${n} kept exactly as they were.`,
      stuck: (xs) => ` Locked ${xs.length === 1 ? "track" : "tracks"} ${list(xs)} ${xs.length === 1 ? "sits" : "sit"} outside this corridor and stay${xs.length === 1 ? "s" : ""} where ${xs.length === 1 ? "it is" : "they are"}.`,
      close: "Close", shot: "Screenshot, full size",
    },
    pl: {
      play: "Odtwórz", pause: "Pauza", replay: "Jeszcze raz",
      readout: (x, n, v) => `Takt ${x} z ${n}. Wysokie: A ${v.hi[0]}%, B ${v.hi[1]}%. Średnie: A ${v.mid[0]}%, B ${v.mid[1]}%. Niskie: A ${v.lo[0]}%, B ${v.lo[1]}%.`,
      names: {
        "1A": "gis-moll", "2A": "dis-moll", "3A": "ais-moll", "4A": "f-moll", "5A": "c-moll", "6A": "g-moll",
        "7A": "d-moll", "8A": "a-moll", "9A": "e-moll", "10A": "h-moll", "11A": "fis-moll", "12A": "cis-moll",
        "1B": "H-dur", "2B": "Fis-dur", "3B": "Des-dur", "4B": "As-dur", "5B": "Es-dur", "6B": "B-dur",
        "7B": "F-dur", "8B": "C-dur", "9B": "G-dur", "10B": "D-dur", "11B": "A-dur", "12B": "E-dur",
      },
      rel: {
        same: ["Ta sama tonacja", "brak ryzyka tonalnego."],
        adjacent: ["Sąsiednia", "jeden krok na kole, więc prawie wszystkie dźwięki są wspólne. Niskie ryzyko tonalne."],
        relative: ["Względna", "tonacja durowa i jej względna molowa używają tych samych dźwięków. Niskie ryzyko tonalne."],
        diagonal: ["Po przekątnej", "jeden krok na kole, ale w drugiej skali (dur albo moll). Średnie ryzyko tonalne."],
        distant: ["Odległa", "dalej niż to, więc wiele dźwięków się różni. Wysokie ryzyko tonalne."],
      },
      keyLabel: "Tonacja utworu B", keyFixed: (id, name) => `Utwór A ma stałą tonację ${id}, ${name}.`, keyPair: (a, b) => `${a} i ${b}`,
      timeCap: "Ostatnie cztery beaty nakładania, w powiększeniu. Odstęp jest rysowany w skali 1 px na ms, żeby było go widać.",
      a: "Utwór A", b: "Utwór B",
      driftCap: "Jak daleko rozjeżdżają się beaty przez 16 taktów. Linia przerywana to 10 ms, punkt, w którym test daje najgorszą ocenę.",
      bar1: "takt 1", bar16: "takt 16", tempoLabel: "Różnica tempa między siatkami: ",
      verdictMax: "Przy 10 ms lub więcej test uznaje to za najgorszy przypadek.", verdictPct: (n) => `To ${n}% drogi do najgorszego przypadku.`,
      timeOut: (bpm, ms, verdict) => [`Utwór B przy ${bpm} BPM. Beaty rozjeżdżają się nawet o `, `${ms} ms`, ` (95. percentyl w całym nakładaniu). ${verdict}`],
      specCap: "Głośność w każdym z 24 pasm, od najniższych wysokości z lewej. Dwa skrajne lewe pasma, poniżej 200 Hz, liczą się podwójnie.",
      clashes: "Pasmo koliduje", low: "niskie", mid: "średnie", high: "wysokie", cut: "Wytnij bas B", uncut: "Przywróć bas B",
      specOut: (score, n, bands, cut) => ["Kolizja pasm ", score, ` w skali modelu od 0 do 1. ${n} z ${bands} pasm koliduje${cut ? ", żadne poniżej 200 Hz" : ""}.`],
      trackLock: (i, on) => `Utwór ${i}, ${on ? "zablokowany" : "odblokowany"}`,
      none: "Nic nie jest zablokowane. Zablokuj utwory, które Ci się podobają, i wygeneruj ponownie.", all: "Wszystko jest zablokowane, więc nie ma czego generować ponownie.",
      some: (n, rest) => `Zablokowane utwory: ${n}. Ponowne generowanie zastąpi pozostałe (${rest}).`, regen: (rest, n) => `Wygenerowano ponownie: zastąpiono ${rest}, zachowano ${n} bez zmian.`,
      stuck: (xs) => xs.length === 1 ? ` Zablokowany utwór ${xs[0]} leży poza tym korytarzem i zostaje na swoim miejscu.`
        : ` Zablokowane utwory ${list(xs)} leżą poza tym korytarzem i zostają na swoich miejscach.`,
      close: "Zamknij", shot: "Zrzut ekranu w pełnym rozmiarze",
    },
  }[LANG];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const make = (ns) => (tag, attrs = {}, ...kids) => {
    const e = ns ? document.createElementNS(ns, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) e.setAttribute(k, v);
    e.append(...kids);
    return e;
  };
  const h = make(null), s = make(SVGNS);
  const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * k);
  /** Runs step(0..1) over ms; returns a cancel function. Jumps to the end when motion is reduced. */
  function tween(ms, step, done) {
    if (reduce.matches || ms <= 0) { step(1); if (done) done(); return () => {}; }
    let raf = 0, dead = false;
    const t0 = performance.now();
    const frame = (now) => {
      if (dead) return;
      const k = clamp((now - t0) / ms);
      step(ease(k));
      if (k < 1) raf = requestAnimationFrame(frame); else if (done) done();
    };
    raf = requestAnimationFrame(frame);
    return () => { dead = true; cancelAnimationFrame(raf); };
  }

  // ------------------------------------------------------------------------------------------ handover explorer
  function explorer() {
    const root = $("#explorer");
    if (!root) return;
    const radios = $$("input[name=recipe]", root), panels = $$(".ex-panel", root);
    const controls = $(".ex-controls", root), play = $(".ex-play", root), scrub = $(".ex-scrub", root), readout = $(".ex-readout", root);
    if (!controls || !radios.length || radios.length !== panels.length) return;
    const stages = panels.map((pn) => $(".stage", pn));
    const curves = stages.map((st) => JSON.parse(st.dataset.curves));
    const bars = stages.map((st) => Number(st.dataset.bars));
    controls.hidden = false;
    let p = 1, cancel = null;
    const current = () => Math.max(0, radios.findIndex((r) => r.checked));
    const level = (pts, t) => {
      if (t <= pts[0][0]) return pts[0][1];
      for (let i = 1; i < pts.length; i++) {
        if (t <= pts[i][0]) {
          const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
          return x1 === x0 ? y1 : y0 + ((y1 - y0) * (t - x0)) / (x1 - x0);
        }
      }
      return pts[pts.length - 1][1];
    };
    function show(v) {
      p = clamp(v);
      for (const st of stages) st.style.setProperty("--p", String(p));
      const i = current(), c = curves[i];
      const q = (d, b) => Math.round(level(c[d][b], p) * 100);
      const text = I.readout(dec(p * bars[i], 1), bars[i], { hi: [q("A", "hi"), q("B", "hi")], mid: [q("A", "mid"), q("B", "mid")], lo: [q("A", "lo"), q("B", "lo")] });
      readout.textContent = text;
      scrub.value = String(Math.round(p * 1000));
      scrub.setAttribute("aria-valuetext", text);
      if (!cancel) play.textContent = p >= 1 ? I.replay : I.play;
    }
    const stop = () => { if (cancel) cancel(); cancel = null; };
    function run(from) {
      stop();
      if (reduce.matches) { show(1); return; }
      const start = from >= 1 ? 0 : from;
      play.textContent = I.pause;
      cancel = tween(6500 * (1 - start), (k) => show(start + (1 - start) * k), () => { cancel = null; show(1); });
    }
    play.addEventListener("click", () => { if (cancel) { stop(); show(p); } else run(p); });
    scrub.addEventListener("input", () => { stop(); show(Number(scrub.value) / 1000); });
    for (const r of radios) r.addEventListener("change", () => run(0));
    show(1);
    if ("IntersectionObserver" in window && !reduce.matches) {
      const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) { io.disconnect(); run(0); }
      }, { threshold: 0.6 });
      io.observe(stages[current()]);
    }
  }

  // ------------------------------------------------------------------------------------------------- key wheel
  function keyWheel() {
    const host = $("#fig-key");
    if (!host) return;
    // Same relation rule as host/src/features.rs `key_relation`, on the wheel notation the app shows (8A, 9B ...).
    const NAMES = I.names, TXT = I.rel;
    const RISK = { same: 0, adjacent: 1, relative: 1, diagonal: 2, distant: 3 };
    const keys = [];
    for (const l of "AB") for (let n = 1; n <= 12; n++) keys.push({ n, l, id: `${n}${l}` });
    const A = keys.find((k) => k.id === "8A");
    const relOf = (a, b) => {
      const d0 = (((a.n - b.n) % 12) + 12) % 12, d = Math.min(d0, 12 - d0), same = a.l === b.l;
      if (d === 0 && same) return "same";
      if (d === 1 && same) return "adjacent";
      if (d === 0) return "relative";
      if (d === 1) return "diagonal";
      return "distant";
    };
    const C = 150;
    const pt = (r, deg) => [C + r * Math.sin((deg * Math.PI) / 180), C - r * Math.cos((deg * Math.PI) / 180)];
    const f1 = (v) => v.toFixed(1);
    const sector = (r0, r1, a0, a1) => {
      const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
      return `M${f1(x0)} ${f1(y0)}A${r1} ${r1} 0 0 1 ${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}A${r0} ${r0} 0 0 0 ${f1(x3)} ${f1(y3)}Z`;
    };
    const svg = s("svg", { class: "wheel", viewBox: "0 0 300 300", "aria-hidden": "true", focusable: "false" });
    const cells = new Map(), labels = new Map(), texts = [];
    for (const k of keys) {
      const [r0, r1] = k.l === "B" ? [100, 146] : [52, 96];
      const mid = (k.n % 12) * 30;
      const cell = s("path", { class: `cell r-${relOf(A, k)}`, d: sector(r0, r1, mid - 13.5, mid + 13.5), "data-key": k.id });
      cells.set(k.id, cell);
      svg.append(cell);
      const [tx, ty] = pt((r0 + r1) / 2, mid);
      const t = s("text", { x: f1(tx), y: f1(ty) }, k.id);
      labels.set(k.id, t);
      texts.push(t);
    }
    texts.forEach((t) => svg.append(t));
    const mid1 = s("text", { class: "mid", x: C, y: C - 6 }), mid2 = s("text", { class: "mid2", x: C, y: C + 10 });
    svg.append(mid1, mid2);
    const select = h("select", { id: "key-b" }, ...keys.map((k) => h("option", { value: k.id }, `${k.id} · ${NAMES[k.id]}`)));
    const out = h("p", { class: "out", role: "status" });
    const risk = h("div", { class: "risk", "aria-hidden": "true" }, h("i"), h("i"), h("i"));
    host.append(svg,
      h("div", { class: "ctl" }, h("label", { for: "key-b" }, I.keyLabel, select), h("span", {}, I.keyFixed("8A", NAMES["8A"]))),
      out, risk);
    function choose(id) {
      const B = keys.find((k) => k.id === id) || keys.find((k) => k.id === "9A");
      for (const [kid, c] of cells) { c.classList.toggle("is-a", kid === A.id); c.classList.toggle("is-b", kid === B.id); }
      for (const [kid, t] of labels) { t.classList.toggle("is-a", kid === A.id); t.classList.toggle("is-b", kid === B.id); }
      const r = relOf(A, B), [name, why] = TXT[r];
      mid1.textContent = name;
      mid2.textContent = I.keyPair(A.id, B.id);
      out.replaceChildren(h("strong", {}, `${B.id}, ${NAMES[B.id]}: ${name}.`), ` ${why.charAt(0).toUpperCase()}${why.slice(1)}`);
      $$("i", risk).forEach((n, i) => n.classList.toggle("on", i < RISK[r]));
      risk.classList.toggle("high", r === "distant");
      select.value = B.id;
    }
    select.addEventListener("change", () => choose(select.value));
    svg.addEventListener("click", (e) => { const c = e.target.closest && e.target.closest(".cell"); if (c) choose(c.dataset.key); });
    choose("9A");
  }

  // -------------------------------------------------------------------------------------------- beat alignment
  function timing() {
    const host = $("#fig-timing");
    if (!host) return;
    // Same measure as host/src/transitions.rs `predicted_alignment`: displacement of B's beats against A's over the
    // overlap, 95th percentile; and the timing risk saturates at 10 ms. Drawn for 16 bars at 128 BPM, from a tempo
    // mismatch that grows linearly over the overlap.
    const BPM = 128, BEAT_MS = 60000 / BPM, BEATS = 64, P95 = 60, LIMIT_MS = 10;
    const X0 = 60, STEP = 80, GX0 = 4, GX1 = 396, GY = 84, GH = 78, GMAX = 45;
    const beats = s("svg", { viewBox: "0 0 400 84", "aria-hidden": "true", focusable: "false" });
    const bTicks = [];
    for (let j = 0; j < 4; j++) {
      const x = X0 + STEP * j;
      beats.append(s("line", { class: "guide", x1: x, x2: x, y1: 2, y2: 82 }),
        s("rect", { class: "tk-a", x: x - 2, y: 8, width: 4, height: 28, rx: 1 }));
      const b = s("rect", { class: "tk-b", x: x - 2, y: 46, width: 4, height: 28, rx: 1 });
      bTicks.push(b);
      beats.append(b);
    }
    const limY = GY - (LIMIT_MS * GH) / GMAX;
    const graph = s("svg", { viewBox: "0 0 400 90", "aria-hidden": "true", focusable: "false" });
    const drift = s("path", { class: "drift", d: "" }), dot = s("circle", { class: "dot", r: 3.5, cx: 0, cy: 0 });
    graph.append(s("line", { class: "axis-l", x1: GX0, x2: GX1, y1: GY, y2: GY }),
      s("line", { class: "limit", x1: GX0, x2: GX1, y1: limY, y2: limY }), drift, dot);
    const swatch = (cls, label) => h("span", {}, h("i", { class: `sw ${cls}` }), label);
    const slider = h("input", { type: "range", id: "tm", min: "-0.15", max: "0.15", step: "0.01", value: "0.03" });
    const val = h("span", { class: "val" });
    const out = h("p", { class: "out", role: "status" });
    const meter = h("span", { class: "meter", "aria-hidden": "true" }, h("i"));
    host.append(
      h("p", { class: "cap" }, I.timeCap),
      h("p", { class: "key" }, swatch("a", I.a), swatch("b", I.b)),
      beats,
      h("p", { class: "cap" }, I.driftCap),
      graph,
      h("p", { class: "axis" }, h("span", {}, I.bar1), h("span", {}, I.bar16)),
      h("div", { class: "ctl" }, h("label", { for: "tm" }, h("span", {}, I.tempoLabel, val), slider)), out, meter);
    host.classList.add("timing");
    function set() {
      const m = Number(slider.value) / 100, a = Math.abs(m);
      val.textContent = `${m >= 0 ? "+" : "−"}${dec(a * 100, 2)}%`;
      bTicks.forEach((b, j) => b.setAttribute("x", String(X0 + STEP * j - (60 + j) * BEAT_MS * m - 2)));
      const ms = (k) => k * BEAT_MS * a;
      const y = (v) => GY - (Math.min(v, GMAX) * GH) / GMAX, x = (k) => GX0 + ((GX1 - GX0) * k) / (BEATS - 1);
      drift.setAttribute("d", `M${GX0} ${GY}L${GX1} ${y(ms(BEATS - 1)).toFixed(1)}`);
      dot.setAttribute("cx", x(P95).toFixed(1));
      dot.setAttribute("cy", y(ms(P95)).toFixed(1));
      const p95 = ms(P95);
      const verdict = p95 >= LIMIT_MS ? I.verdictMax : I.verdictPct(Math.round((p95 / LIMIT_MS) * 100));
      const [pre, strong, post] = I.timeOut(dec(BPM * (1 + m), 2), p95.toFixed(0), verdict);
      out.replaceChildren(pre, h("strong", {}, strong), post);
      const fill = $("i", meter);
      fill.style.width = `${Math.round(clamp(p95 / LIMIT_MS) * 100)}%`;
      meter.classList.toggle("hot", p95 >= LIMIT_MS);
    }
    slider.addEventListener("input", set);
    set();
  }

  // ------------------------------------------------------------------------------------------ low-end clash
  function spectrum() {
    const host = $("#fig-spectrum");
    if (!host) return;
    // Same rule as host/src/models.rs `collision` on 24 critical bands (Bark): both bands within 20 dB of their own peak,
    // within 6 dB of each other, bands below 200 Hz (the first two) counting double. The spectra are invented.
    const BANDS = 24, LOW = 2;
    const SPEC_A = [-6, -2, -9, -17, -26, -22, -24, -23, -28, -30, -33, -35, -37, -40, -42, -44, -47, -49, -52, -54, -57, -59, -60, -60];
    const SPEC_B = [-9, -1, -10, -21, -24, -18, -16, -19, -22, -26, -29, -33, -36, -38, -41, -43, -46, -48, -51, -53, -56, -58, -60, -60];
    function collision(a, b) {
      const pa = Math.max(...a), pb = Math.max(...b);
      let hit = 0, tot = 0;
      const clash = [];
      for (let z = 0; z < BANDS; z++) {
        const e = (z < LOW ? 2 : 1) * (10 ** ((a[z] - pa) / 10) + 10 ** ((b[z] - pb) / 10));
        const c = a[z] > pa - 20 && b[z] > pb - 20 && Math.abs(a[z] - b[z]) < 6;
        tot += e;
        if (c) hit += e;
        clash.push(c);
      }
      return { score: tot > 0 ? hit / tot : 0, clash };
    }
    const BASE = 150, BH = 140, X0 = 8, PITCH = 16.3, W = 6.5;
    const svg = s("svg", { viewBox: "0 0 400 156", "aria-hidden": "true", focusable: "false" });
    const bg = [], colA = [], colB = [];
    for (let z = 0; z < BANDS; z++) {
      const x = X0 + z * PITCH;
      bg.push(s("rect", { class: "clash-bg", x: x - 1.6, y: 2, width: 2 * W + 3.2, height: BASE - 2 }));
      colA.push(s("rect", { class: "col col-a", x, y: BASE - BH, width: W, height: BH, rx: 1 }));
      colB.push(s("rect", { class: "col col-b", x: x + W + 0.6, y: BASE - BH, width: W, height: BH, rx: 1 }));
    }
    svg.append(...bg, ...colA, ...colB, s("line", { class: "base", x1: 4, x2: 396, y1: BASE, y2: BASE }));
    const swatch = (cls, label) => h("span", {}, h("i", { class: `sw ${cls}` }), label);
    const toggle = h("button", { type: "button", class: "toggle", "aria-pressed": "false" }, I.cut);
    const out = h("p", { class: "out", role: "status" });
    const meter = h("span", { class: "meter", "aria-hidden": "true" }, h("i"));
    host.append(
      h("p", { class: "cap" }, I.specCap),
      h("p", { class: "key" }, swatch("a", I.a), swatch("b", I.b), swatch("x", I.clashes)),
      svg,
      h("p", { class: "axis" }, h("span", {}, I.low), h("span", {}, I.mid), h("span", {}, I.high)),
      h("div", { class: "ctl" }, toggle), out, meter);
    host.classList.add("spec");
    function paint() {
      const cut = toggle.getAttribute("aria-pressed") === "true";
      const b = SPEC_B.map((v, z) => (cut && z < LOW ? -80 : v));
      const { score, clash } = collision(SPEC_A, b);
      const hgt = (db) => clamp((db + 60) / 60);
      for (let z = 0; z < BANDS; z++) {
        colA[z].style.transform = `scaleY(${hgt(SPEC_A[z]).toFixed(3)})`;
        colB[z].style.transform = `scaleY(${hgt(b[z]).toFixed(3)})`;
        bg[z].classList.toggle("on", clash[z]);
      }
      const n = clash.filter(Boolean).length;
      const [pre, strong, post] = I.specOut(dec(score, 2), n, BANDS, cut);
      out.replaceChildren(pre, h("strong", {}, strong), post);
      $("i", meter).style.width = `${Math.round(clamp(score) * 100)}%`;
      meter.classList.toggle("hot", score > 0.3);
      toggle.textContent = cut ? I.uncut : I.cut;
    }
    toggle.addEventListener("click", () => { toggle.setAttribute("aria-pressed", String(toggle.getAttribute("aria-pressed") !== "true")); paint(); });
    paint();
  }

  // ------------------------------------------------------------------------------------- journeys and locks
  function journeys() {
    const root = $(".journey");
    if (!root) return;
    const presets = JSON.parse(root.dataset.journeys);
    const N = 10, SAMPLES = 48;
    const plot = $(".jr-plot", root), locksEl = $(".jr-locks", root), status = $(".jr-status", root);
    const regen = $(".jr-regen", root), unlock = $(".jr-unlock", root), picks = $$(".jr-pick button", root);
    root.hidden = false;
    const X = (i) => ((i + 0.5) / N) * 1000, Y = (e) => 272 - e * 244;
    // Same interpolation as host/src/planner.rs `corridor_at`.
    const corridorAt = (c, x) => {
      if (x <= c[0][0]) return [c[0][1], c[0][2]];
      for (let i = 1; i < c.length; i++) {
        if (x <= c[i][0]) {
          const t = (x - c[i - 1][0]) / Math.max(c[i][0] - c[i - 1][0], 1e-9);
          return [c[i - 1][1] + t * (c[i][1] - c[i - 1][1]), c[i - 1][2] + t * (c[i][2] - c[i - 1][2])];
        }
      }
      const l = c[c.length - 1];
      return [l[1], l[2]];
    };
    const xs = Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);
    const corridorOf = (key) => xs.map((x) => corridorAt(presets[key], x));
    const rng = (seed) => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let key = "warm_up", seed = 1, cancel = null;
    const pick = (rand, i) => { const [lo, hi] = corridorAt(presets[key], (i + 0.5) / N); return lo + (hi - lo) * (0.12 + 0.76 * rand()); };
    let energy = (() => { const r = rng(seed); return Array.from({ length: N }, (_, i) => pick(r, i)); })();
    let shown = energy.slice(), corr = corridorOf(key);
    const locked = new Set([0, 1]);

    const corrPath = s("path", { class: "corr" });
    const links = Array.from({ length: N - 1 }, () => s("line", { class: "link" }));
    const tracks = Array.from({ length: N }, (_, i) => s("rect", { class: `tr ${i % 2 ? "b" : "a"}`, x: X(i) - 38, width: 76, height: 16, rx: 5 }));
    plot.append(corrPath, ...links, ...tracks);
    const lockBtns = Array.from({ length: N }, (_, i) => {
      const b = h("button", { type: "button", "aria-pressed": "false" }, h("span", { class: "pad", "aria-hidden": "true" }), h("span", { class: "num" }, String(i + 1)));
      b.addEventListener("click", () => { locked.has(i) ? locked.delete(i) : locked.add(i); refresh("lock"); });
      return b;
    });
    locksEl.append(...lockBtns);

    function paint() {
      const up = corr.map(([, hi], i) => `${(xs[i] * 1000).toFixed(1)} ${Y(hi).toFixed(1)}`);
      const dn = corr.map(([lo], i) => `${(xs[i] * 1000).toFixed(1)} ${Y(lo).toFixed(1)}`).reverse();
      corrPath.setAttribute("d", `M${up.join("L")}L${dn.join("L")}Z`);
      tracks.forEach((r, i) => r.setAttribute("y", (Y(shown[i]) - 8).toFixed(1)));
      links.forEach((l, i) => {
        l.setAttribute("x1", (X(i) + 38).toFixed(1)); l.setAttribute("y1", Y(shown[i]).toFixed(1));
        l.setAttribute("x2", (X(i + 1) - 38).toFixed(1)); l.setAttribute("y2", Y(shown[i + 1]).toFixed(1));
      });
    }
    const outside = (i) => { const [lo, hi] = corridorAt(presets[key], (i + 0.5) / N); return energy[i] < lo - 0.04 || energy[i] > hi + 0.04; };
    function refresh(why) {
      const n = locked.size;
      lockBtns.forEach((b, i) => {
        b.setAttribute("aria-pressed", String(locked.has(i)));
        b.setAttribute("aria-label", I.trackLock(i + 1, locked.has(i)));
        tracks[i].classList.toggle("is-locked", locked.has(i));
        tracks[i].classList.toggle("is-out", outside(i));
      });
      regen.disabled = n === 0 || n === N;
      unlock.disabled = n === 0;
      const stuck = [...locked].filter(outside).sort((a, b) => a - b).map((i) => i + 1);
      let msg = n === 0 ? I.none : n === N ? I.all : I.some(n, N - n);
      if (why === "regen") msg = I.regen(N - n, n);
      if (stuck.length) msg += I.stuck(stuck);
      status.textContent = msg;
    }
    const stop = () => { if (cancel) cancel(); cancel = null; };
    regen.addEventListener("click", () => {
      stop();
      seed += 1;
      const r = rng(seed * 7919);
      const from = shown.slice();
      energy = energy.map((e, i) => { const v = pick(r, i); return locked.has(i) ? e : v; });
      const to = energy.slice();
      cancel = tween(550, (k) => { shown = from.map((v, i) => v + (to[i] - v) * k); paint(); }, () => { cancel = null; });
      refresh("regen");
    });
    unlock.addEventListener("click", () => { locked.clear(); refresh("lock"); });
    function choose(next, focus) {
      stop();
      key = next;
      picks.forEach((b) => { const on = b.dataset.journey === key; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
      const from = corr, to = corridorOf(key);
      cancel = tween(450, (k) => { corr = from.map((c, i) => [c[0] + (to[i][0] - c[0]) * k, c[1] + (to[i][1] - c[1]) * k]); paint(); }, () => { cancel = null; });
      refresh("journey");
    }
    picks.forEach((b, i) => {
      b.tabIndex = b.getAttribute("aria-checked") === "true" ? 0 : -1;
      b.addEventListener("click", () => choose(b.dataset.journey, false));
      b.addEventListener("keydown", (e) => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!d) return;
        e.preventDefault();
        choose(picks[(i + d + picks.length) % picks.length].dataset.journey, true);
      });
    });
    paint();
    refresh("start");
  }

  // ---------------------------------------------------------------------------- screenshots, navigation
  function lightbox() {
    const links = $$("a.zoom");
    if (!links.length || typeof HTMLDialogElement !== "function") return;
    const img = h("img", { alt: "" });
    const close = h("button", { type: "button", class: "lb-close" }, I.close);
    const dlg = h("dialog", { class: "lightbox", "aria-label": I.shot }, img, close);
    document.body.append(dlg);
    close.addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    for (const a of links) {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        img.src = a.getAttribute("href");
        img.alt = $("img", a).alt;
        dlg.showModal();
      });
    }
  }

  function navSpy() {
    if (!("IntersectionObserver" in window)) return;
    const links = new Map($$('.nav a[href^="#"]').map((a) => [a.getAttribute("href").slice(1), a]));
    const group = { explore: "explore", how: "how", checks: "how", control: "how", trust: "how", status: "status", download: null, faq: null };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const target = group[e.target.id];
        for (const [id, a] of links) { if (id === target) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); }
      }
    }, { rootMargin: "-40% 0px -55% 0px" });
    for (const id of Object.keys(group)) { const sec = document.getElementById(id); if (sec) io.observe(sec); }
  }

  // Switching language keeps the reader's place: the link carries the id of the section in view.
  function langLinks() {
    const ids = ["explore", "how", "checks", "control", "trust", "status", "download", "faq"];
    for (const a of $$(".lang a:not([aria-current])")) {
      a.addEventListener("click", (e) => {
        let id = "";
        for (const i of ids) { const el = document.getElementById(i); if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.4) id = i; }
        if (!id) return;
        e.preventDefault();
        window.location.href = `${a.getAttribute("href")}#${id}`;
      });
    }
  }

  for (const fn of [explorer, keyWheel, timing, spectrum, journeys, lightbox, navSpy, langLinks]) {
    try { fn(); } catch (err) { console.error(`${fn.name} failed`, err); }
  }
})();
