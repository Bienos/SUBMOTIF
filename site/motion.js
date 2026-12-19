// SUBMOTIF landing page: the animated layer (ADR-083). Progressive enhancement only: without this file the page is
// complete and readable. Respects prefers-reduced-motion (one still frame, no reveals), pauses the canvas when it is
// off screen or the tab is hidden, and never sets a style attribute (CSP): positions go through CSSOM custom properties.
(() => {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pl = document.documentElement.lang === "pl";
  const words = pl
    ? { yours: "Twój system", mac: "Pobierz na macOS", win: "Pobierz na Windowsa" }
    : { yours: "Your system", mac: "Download for macOS", win: "Download for Windows" };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  // ---------------------------------------------------------------- hero mixer readout and the word that changes on the beat
  // Decorative (aria-hidden): the crossfader follows the canvas playhead, the bar counter ticks at 128 BPM and every
  // eight beats the last word of the headline scrambles into the next one. The h1 keeps its full sentence in aria-label.
  function hudController() {
    const el = $(".hud"), barN = $(".hud .bar-n"), swap = $(".hero h1 .swap");
    const list = swap ? swap.dataset.words.split("|") : [];
    let lastBeat = -1, wordIx = 0, scrambling = 0;
    const glyphs = "ABCDEFGHJKLMNOPRSTUWXYZ#/<>*+=0123456789";
    const meas = swap ? Object.assign(document.createElement("span"), { className: "w swap measure" }) : null;
    if (meas) { meas.setAttribute("aria-hidden", "true"); swap.parentElement.append(meas); }
    const fit = (word) => { if (!meas) return; meas.textContent = word; swap.style.setProperty("--sw", `${meas.getBoundingClientRect().width}px`); };
    if (swap) { fit(swap.textContent); window.addEventListener("resize", () => fit(swap.textContent), { passive: true }); document.fonts?.ready.then(() => fit(swap.textContent)); }
    const scramble = (to) => {
      fit(to);
      const from = swap.textContent, n = Math.max(from.length, to.length), t1 = performance.now(), dur = 420;
      cancelAnimationFrame(scrambling);
      swap.classList.add("hot");
      const tick = (now) => {
        const k = Math.min(1, (now - t1) / dur);
        let s = "";
        for (let i = 0; i < n; i++) {
          if (i < to.length * k) s += to[i] || "";
          else s += i < to.length ? glyphs[(Math.random() * glyphs.length) | 0] : "";
        }
        swap.textContent = s;
        if (k < 1) scrambling = requestAnimationFrame(tick); else { swap.textContent = to; swap.classList.remove("hot"); }
      };
      scrambling = requestAnimationFrame(tick);
    };
    return (t, beat, head, kick) => {
      if (!el) return;
      el.style.setProperty("--xf", head.toFixed(3));
      el.style.setProperty("--va", ((1 - head) * (0.45 + 0.55 * kick)).toFixed(3));
      el.style.setProperty("--vb", (head * (0.45 + 0.55 * kick)).toFixed(3));
      const b = Math.floor(t / beat);
      if (b === lastBeat) return;
      lastBeat = b;
      el.classList.toggle("on", b % 2 === 0);
      if (barN) barN.textContent = String((Math.floor(b / 4) % 16) + 1);
      if (swap && list.length && b > 0 && b % 8 === 0) { wordIx = (wordIx + 1) % list.length; scramble(list[wordIx]); }
    };
  }

  // ---------------------------------------------------------------- hero "motif field"
  // Two families of waveform ribbons: track A (blue) on the left hands over to track B (amber) on the right across a
  // lime playhead that sweeps slowly, like the bass exchange drawn further down. The amplitude kicks at 128 BPM and the
  // ribbons bend around the pointer. Purely decorative: it is not audio and not a measurement.
  const canvas = $(".field");
  if (canvas && canvas.getContext) {
    const ctx = canvas.getContext("2d");
    const A = [158, 190, 255], B = [255, 203, 120], GO = [201, 250, 54];
    const BEAT = 60 / 128;
    let w = 0, h = 0, dpr = 1, running = false, visible = true, raf = 0, t0 = performance.now();
    const ptr = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4 };
    const LINES = 26;
    const ripples = []; // click/tap 'drops': rings that push the ribbons apart
    const hud = hudController();
    const seeds = Array.from({ length: LINES }, (_, i) => ({
      f1: 1.2 + ((i * 7) % 5) * 0.35, f2: 3.1 + ((i * 3) % 7) * 0.5, ph: i * 0.73, sp: 0.18 + (i % 4) * 0.05, amp: 0.55 + ((i * 5) % 9) / 14,
    }));
    const motes = Array.from({ length: 70 }, (_, i) => ({ y: Math.random(), s: Math.random() * 1.6 + 0.4, v: Math.random() * 0.35 + 0.1, o: Math.random() * 6.28, k: i }));

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!running) frame(performance.now());
    };
    const mix = (a, b, k) => `${Math.round(a[0] + (b[0] - a[0]) * k)},${Math.round(a[1] + (b[1] - a[1]) * k)},${Math.round(a[2] + (b[2] - a[2]) * k)}`;

    const frame = (now) => {
      const t = (now - t0) / 1000;
      ptr.x += (ptr.tx - ptr.x) * 0.08; ptr.y += (ptr.ty - ptr.y) * 0.08;
      const beatPhase = (t % BEAT) / BEAT;
      const kick = Math.exp(-beatPhase * 6); // decaying punch on every beat
      const head = 0.5 + 0.2 * Math.sin(t * 0.13);  // playhead (0..1 of the width) drifting through the handover
      const hx = head * w;
      hud(t, BEAT, head, kick);
      for (let r = ripples.length - 1; r >= 0; r--) if (t - ripples[r].t > 2.4) ripples.splice(r, 1);
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      const top = h * 0.12, span = h * 0.8, step = Math.max(6, w / 180);
      for (let i = 0; i < LINES; i++) {
        const s = seeds[i];
        const base = top + (i / (LINES - 1)) * span;
        const depth = 0.35 + 0.65 * Math.sin((i / (LINES - 1)) * Math.PI);
        ctx.beginPath();
        for (let x = -step; x <= w + step; x += step) {
          const u = x / w;
          const env = Math.sin(Math.PI * Math.min(1, Math.max(0, u * 1.05)));          // fade in/out at the edges
          const a = Math.sin(u * 6.283 * s.f1 + t * s.sp * 6 + s.ph);
          const b = Math.sin(u * 6.283 * s.f2 - t * s.sp * 4 + s.ph * 2) * 0.45;
          const near = Math.exp(-((x - hx) ** 2) / (2 * (w * 0.09) ** 2));            // turbulence at the handover
          const dx = x - ptr.x, dy = base - ptr.y;
          const pull = Math.exp(-(dx * dx + dy * dy) / (2 * 140 * 140));
          const amp = h * 0.028 * s.amp * depth * (1 + kick * 0.9 + near * 1.6) * env;
          let y = base + (a + b) * amp + pull * 70 * Math.sign(dy || 1) * (0.6 + 0.4 * Math.sin(t + i));
          for (const rp of ripples) {
            const age = t - rp.t, rad = age * 520, d = Math.hypot(x - rp.x, base - rp.y);
            y += Math.exp(-((d - rad) ** 2) / (2 * 38 * 38)) * 46 * Math.exp(-age * 1.6) * Math.sign(base - rp.y || 1);
          }
          if (x === -step) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        const g = ctx.createLinearGradient(0, 0, w, 0);
        const alpha = (0.1 + 0.32 * depth) * (0.85 + kick * 0.3);
        g.addColorStop(0, `rgba(${mix(A, A, 0)},0)`);
        g.addColorStop(Math.max(0.01, head - 0.2), `rgba(${mix(A, A, 0)},${alpha})`);
        g.addColorStop(head, `rgba(${mix(A, B, 0.5)},${alpha * 1.25})`);
        g.addColorStop(Math.min(0.99, head + 0.2), `rgba(${mix(B, B, 0)},${alpha})`);
        g.addColorStop(1, `rgba(${mix(B, B, 0)},0)`);
        ctx.strokeStyle = g;
        ctx.lineWidth = 0.6 + depth * 1.1;
        ctx.stroke();
      }
      // playhead: a soft lime column that flashes on the beat
      const col = ctx.createLinearGradient(hx - 60, 0, hx + 60, 0);
      col.addColorStop(0, "rgba(201,250,54,0)"); col.addColorStop(0.5, `rgba(201,250,54,${0.05 + kick * 0.07})`); col.addColorStop(1, "rgba(201,250,54,0)");
      ctx.fillStyle = col; ctx.fillRect(hx - 60, 0, 120, h);
      ctx.fillStyle = `rgba(${GO.join(",")},${0.35 + kick * 0.4})`; ctx.fillRect(hx - 0.5, top - 20, 1, span + 40);
      // motes rising along the playhead
      for (const m of motes) {
        const yy = ((m.y - t * m.v * 0.08) % 1 + 1) % 1;
        const xx = hx + Math.sin(t * 0.7 + m.o) * (30 + (m.k % 7) * 14);
        const c = xx < hx ? A : B;
        ctx.fillStyle = `rgba(${c.join(",")},${0.25 + 0.5 * Math.sin(yy * Math.PI)})`;
        ctx.beginPath(); ctx.arc(xx, top - 20 + yy * (span + 40), m.s, 0, 6.283); ctx.fill();
      }
      for (const rp of ripples) {
        const age = t - rp.t;
        ctx.strokeStyle = `rgba(201,250,54,${0.5 * Math.exp(-age * 1.8)})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(rp.x, rp.y, age * 520, 0, 6.283); ctx.stroke();
      }
      ctx.globalCompositeOperation = "source-over";
      if (running) raf = requestAnimationFrame(frame);
    };
    const start = () => { if (running || reduce.matches || !visible || document.hidden) return; running = true; raf = requestAnimationFrame(frame); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };
    resize();
    window.addEventListener("resize", resize, { passive: true });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); }).observe(canvas);
    }
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
    reduce.addEventListener?.("change", () => (reduce.matches ? (stop(), frame(performance.now())) : start()));
    const stage = canvas.parentElement;
    stage.addEventListener("pointermove", (e) => {
      const r = canvas.getBoundingClientRect(); ptr.tx = e.clientX - r.left; ptr.ty = e.clientY - r.top;
      stage.style.setProperty("--sx", `${ptr.tx}px`); stage.style.setProperty("--sy", `${ptr.ty}px`);
    }, { passive: true });
    stage.addEventListener("pointerdown", (e) => {
      if (reduce.matches || e.target.closest("a, button")) return;
      const r = canvas.getBoundingClientRect();
      ripples.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: (performance.now() - t0) / 1000 });
      if (ripples.length > 6) ripples.shift();
      stage.classList.remove("dropped"); void stage.offsetWidth; stage.classList.add("dropped");
    });
    stage.addEventListener("pointerleave", () => { ptr.tx = ptr.ty = -1e4; });
    start();
  }

  // ---------------------------------------------------------------- header: transparent over the hero, scroll progress
  const top = $(".top"), bar = $(".progress span"), heroStage = $(".hero-stage");
  const onScroll = () => {
    const y = window.scrollY, max = document.documentElement.scrollHeight - window.innerHeight;
    top?.classList.toggle("at-top", y < 24);
    heroStage?.style.setProperty("--lift", Math.min(1, y / (heroStage.offsetHeight || 1)).toFixed(3));
    bar?.style.setProperty("--p", max > 0 ? (y / max).toFixed(4) : "0");
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  // ---------------------------------------------------------------- reveals
  if ("IntersectionObserver" in window && !reduce.matches) {
    const h1 = $(".hero h1");
    if (h1) {
      h1.classList.add("rv-words");
      let ci = 0;
      $$(".w:not(.swap):not(.hl)", h1).forEach((wd) => {
        const txt = wd.textContent; wd.textContent = "";
        for (const ch of txt) { const s = document.createElement("span"); s.className = "ch"; s.textContent = ch; s.style.setProperty("--c", String(ci++)); wd.append(s); }
      });
      $$(".w", h1).forEach((el, i) => el.style.setProperty("--d", `${0.08 + i * 0.14}s`));
      requestAnimationFrame(() => requestAnimationFrame(() => h1.classList.add("in")));
    }
    const groups = [
      [".section .kicker", 0], [".section h2", 0], [".section .intro", 0.08], [".scenes > .scene", 0.08], [".for", 0], [".diffs > li", 0.06], [".moves > li", 0.15], [".flow-cta", 0], [".explorer", 0.12], [".step", 0], [".checks > *", 0.1],
      [".ledger > section", 0.12], [".cards > .card", 0.12], [".others", 0], [".faq details", 0.05], [".foot .cols > p", 0.1],
      [".hero .lede", 0.5], [".hero .cta", 0.65], [".eyebrow", 0], ["#trust .wrap > *:not(h2)", 0.06],
    ];
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    const seen = new Set();
    for (const [sel, stagger] of groups) {
      $$(sel).forEach((el, i) => {
        if (seen.has(el)) return; seen.add(el);
        el.classList.add("rv");
        const sibIndex = stagger ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
        el.style.setProperty("--d", `${Math.min(sibIndex * stagger, 0.6)}s`);
        io.observe(el);
      });
    }
  }

  // ---------------------------------------------------------------- your system: highlight and lead with the right card
  const ua = navigator.userAgent || "", plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
  const mobile = /Android|iPhone|iPad|iPod/i.test(ua) || (navigator.userAgentData && navigator.userAgentData.mobile);
  const os = mobile ? null : /Mac/i.test(plat) || /Mac OS X/.test(ua) ? "mac" : /Win/i.test(plat) || /Windows/.test(ua) ? "win" : null;
  if (os) {
    const card = $(`.card[data-os="${os}"]`);
    if (card) {
      card.classList.add("yours");
      const tag = document.createElement("span");
      tag.className = "yours-tag"; tag.textContent = words.yours;
      card.prepend(tag);
      const heroBtn = $(".hero .cta .btn");
      if (heroBtn && $$(".cards > .card").length > 1) heroBtn.textContent = words[os];
    }
  }

  // ---------------------------------------------------------------- scenario tiles: richer, more realistic scenes (decorative, aria-hidden)
  (function scenes() {
    const pl2 = document.documentElement.lang === "pl";
    const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
    const wave = (n, seed, shape) => { const r = rnd(seed); return Array.from({ length: n }, (_, i) => { const u = i / n; const e = shape ? shape(u) : 1; return `<i class="wb" data-h="${Math.round((0.25 + 0.75 * r() ** 1.3) * e * 100)}"></i>`; }).join(""); };
    const sizeBars = (root) => root.querySelectorAll(".wb").forEach((b) => b.style.setProperty("--h", `${b.dataset.h}%`));
    const set = (sel, html) => { const el = document.querySelector(sel); if (el) { el.innerHTML = html; el.classList.add("rich"); sizeBars(el); } return el; };
    // 1 · folder to set: rows get scanned, tagged, then re-sorted by energy
    const T = [["Low Tide.flac", 126, "8A", 0.35], ["Pressure.aiff", 130, "9A", 0.8], ["Night Bus.mp3", 127, "8A", 0.5], ["Concrete.wav", 132, "10A", 0.95], ["Dark Matter.wav", 128, "9A", 0.65]];
    const order = T.map((t, i) => [t[3], i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const fold = set(".viz-fold", `<div class="vz-head"><span>${pl2 ? "Folder" : "Folder"}</span><span>BPM</span><span>${pl2 ? "Tonacja" : "Key"}</span><span>${pl2 ? "Energia" : "Energy"}</span></div>` +
      T.map((t, i) => `<div class="vz-row" data-y0="${i}" data-y1="${order.indexOf(i)}"><i class="wf">${wave(18, 11 + i)}</i><b>${t[0]}</b><span class="c">${t[1]}</span><span class="c">${t[2]}</span><span class="en"><s data-w="${Math.round(t[3] * 100)}"></s></span></div>`).join("") + `<span class="vz-scan"></span>`);
    fold?.querySelectorAll(".vz-row").forEach((r, i) => { r.style.setProperty("--y0", r.dataset.y0); r.style.setProperty("--y1", r.dataset.y1); r.style.setProperty("--i", String(i)); r.querySelector(".en s").style.setProperty("--w", `${r.querySelector(".en s").dataset.w}%`); });
    // 2 · hear a transition: A fades out, B fades in under a playhead, crossfader follows
    set(".viz-hear", `<div class="dk a"><b>A</b><div class="wv">${wave(64, 5, (u) => 1 - 0.85 * Math.max(0, u - 0.35) / 0.65)}</div></div>` +
      `<div class="dk b"><b>B</b><div class="wv">${wave(64, 9, (u) => 0.15 + 0.85 * Math.min(1, u / 0.65))}</div></div>` +
      `<div class="xfd"><span>A</span><i><s></s></i><span>B</span></div><span class="ph"></span>`);
    // 3 · energy arc: blocks land on the curve one after another
    const pts = [[6, 74], [18, 68], [30, 62], [42, 52], [54, 46], [66, 38], [78, 30], [90, 20]];
    set(".viz-arc", `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="arcg" x1="0" x2="1"><stop offset="0" stop-color="#9ebeff"/><stop offset="1" stop-color="#ffcb78"/></linearGradient></defs>` +
      `<path class="band" d="M0 88 L100 36 L100 8 L0 60 Z"/><path class="line" d="M6 74 C18 70 26 62 42 52 S66 40 90 20"/>` +
      pts.map((p, i) => `<rect class="blk" x="${p[0] - 4}" y="${p[1] - 2.2}" width="8" height="4.4" rx="1.6" fill="${i % 2 ? "#ffcb78" : "#9ebeff"}" data-i="${i}"/>`).join("") + `</svg><span class="arc-l">${pl2 ? "Rozgrzewka → szczyt" : "Warm-up → peak"}</span>`)
      ?.querySelectorAll(".blk").forEach((b) => b.style.setProperty("--i", b.dataset.i));
    // 4 · lock and reshuffle: locked rows hold, open rows spin like a reel
    const names = [["Low Tide", "Night Bus", "Pressure"], ["Dark Matter"], ["Static Bloom", "Glass Run", "Lunar Drive"], ["Concrete"], ["Velvet Pulse", "Signal Rooms", "Echo Engine"]];
    set(".viz-lock", names.map((n, i) => `<div class="lk-row ${n.length === 1 ? "on" : ""}"><span class="no">${i + 1}</span><span class="reel"><span>${(n.length === 1 ? n : [...n, n[0]]).map((x) => `<b>${x}</b>`).join("")}</span></span><span class="bpm">${126 + i}</span><i class="lk"></i></div>`).join("") +
      `<span class="regen">${pl2 ? "Wygeneruj ponownie" : "Regenerate"}</span>`);
    // 5 · four decks: a timeline with clips; decks 3 and 4 carry loops with the low end cut
    set(".viz-layer", [["1", "a", 4, 70], ["2", "b", 42, 58], ["3", "c", 20, 26], ["4", "d", 56, 30]].map(([n, c, x, w], i) =>
      `<div class="ln ${c}"><b>${n}</b><div class="tl"><span class="clip" data-x="${x}" data-w="${w}">${wave(Math.round(w / 2), 21 + i)}${i > 1 ? `<em>${pl2 ? "bez dołu" : "low cut"}</em>` : ""}</span>${i > 1 ? `<span class="clip ghost" data-x="${x + w + 4}" data-w="${w}">${wave(Math.round(w / 2), 21 + i)}</span>` : ""}</div></div>`).join("") + `<span class="ph"></span>`)
      ?.querySelectorAll(".clip").forEach((c) => { c.style.setProperty("--x", `${c.dataset.x}%`); c.style.setProperty("--w", `${c.dataset.w}%`); });
    // 6 · rehearse and export: a turntable, and the mix rendering to a file
    set(".viz-take", `<div class="tt"><span class="plat"><span class="rec"><span class="lab"></span></span></span><span class="arm"></span><span class="sp">33</span></div>` +
      `<div class="exp"><b>set-friday.wav</b><i><s></s></i><span>WAV · CUE · M3U</span></div>`);
  })();

  // ---------------------------------------------------------------- pointer: glow on cards, tilt on screenshots, magnetic buttons
  if (finePointer && !reduce.matches) {
    const glow = (el) => el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--gx", `${e.clientX - r.left}px`); el.style.setProperty("--gy", `${e.clientY - r.top}px`);
    }, { passive: true });
    $$(".card, .scene").forEach(glow);
    $$(".shot .frame").forEach((el) => {
      glow(el);
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        el.style.setProperty("--ry", `${(px * 6).toFixed(2)}deg`); el.style.setProperty("--rx", `${(-py * 5).toFixed(2)}deg`);
      }, { passive: true });
      el.addEventListener("pointerleave", () => { el.style.setProperty("--ry", "0deg"); el.style.setProperty("--rx", "0deg"); });
    });
    $$(".btn").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${((e.clientX - r.left) / r.width - 0.5) * 6}px`);
        el.style.setProperty("--my", `${((e.clientY - r.top) / r.height - 0.5) * 6 - 2}px`);
      }, { passive: true });
      el.addEventListener("pointerleave", () => { el.style.setProperty("--mx", "0px"); el.style.setProperty("--my", "0px"); });
    });
  }
})();
