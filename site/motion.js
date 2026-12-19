// SUBMOTIF landing page: the animated layer (ADR-083). Progressive enhancement only: without this file the page is
// complete and readable. Respects prefers-reduced-motion (one still frame, no reveals), pauses the canvas when it is
// off screen or the tab is hidden, and never sets a style attribute (CSP): positions go through CSSOM custom properties.
(() => {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pl = document.documentElement.lang === "pl";
  const words = pl
    ? { yours: "Twój system", mac: "Pobierz na macOS", win: "Pobierz na Windowsa", details: "Szczegóły", hide: "Ukryj szczegóły",
        also: { mac: "Także na macOS", win: "Także na Windowsa" } }
    : { yours: "Your system", mac: "Download for macOS", win: "Download for Windows", details: "Details", hide: "Hide details",
        also: { mac: "Also for macOS", win: "Also for Windows" } };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  // ---------------------------------------------------------------- the headline word that changes on the beat
  // Decorative (aria-hidden): every eight beats at 128 BPM the last word of the headline scrambles into the next one.
  // The h1 keeps its full sentence in aria-label.
  function hudController() {
    const swap = $(".hero h1 .swap");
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
    return (t, beat) => {
      const b = Math.floor(t / beat);
      if (b === lastBeat) return;
      lastBeat = b;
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

  // ---------------------------------------------------------------- the main download button sits on a live spectrum
  // A field of lime bars behind the button: it breathes on the 128 BPM beat, rises toward the pointer and swells when the button is used.
  // Decorative (aria-hidden, pointer-events off): the button stays a plain download link. One still frame with reduced motion.
  const spectrumFor = (btn) => {
    const host = document.createElement("div");
    const cv = document.createElement("canvas");
    host.className = "spec"; cv.setAttribute("aria-hidden", "true");
    btn.parentNode.insertBefore(host, btn); host.append(cv, btn);
    const g = cv.getContext("2d");
    if (!g) return;
    const BEAT = 60 / 128, BAR = 9, t0 = performance.now();
    let w = 1, h = 1, px = -1, flash = -9, raf = 0, visible = true;
    const fit = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const draw = (now) => {
      const t = (now - t0) / 1000, still = reduce.matches;
      const k = still ? 0.5 : Math.exp(-((t % BEAT) / BEAT) * 6), boost = Math.max(0, 1 - (t - flash) / 0.9);
      g.clearRect(0, 0, w, h);
      const n = Math.floor(w / BAR);
      for (let i = 0; i < n; i++) {
        const u = i / n, x = i * BAR + BAR / 2, d = still ? 0 : t;
        const noise = Math.abs(Math.sin(u * 41 + d * 1.7) * Math.cos(u * 13 - d * 0.9));
        const near = px >= 0 ? Math.exp(-Math.pow((u - px) * 7, 2)) : 0;
        const hh = (0.08 + 0.3 * noise + 0.2 * k * (0.4 + noise) + 0.55 * near + 0.5 * boost * noise) * h * 0.5;
        g.fillStyle = `rgba(201,250,54,${(0.25 + 0.6 * Math.min(1, near + k * 0.4 + boost)).toFixed(3)})`;
        g.fillRect(x - 2, h / 2 - hh, 4, hh * 2);
      }
      g.fillStyle = "#c9fa36"; g.shadowColor = "#c9fa36"; g.shadowBlur = 16 + 14 * k; g.fillRect(0, h / 2 - 1, w, 2); g.shadowBlur = 0;
    };
    const loop = (now) => { draw(now); raf = requestAnimationFrame(loop); };
    const run = () => { cancelAnimationFrame(raf); raf = 0; if (reduce.matches || !visible || document.hidden) draw(performance.now()); else raf = requestAnimationFrame(loop); };
    host.addEventListener("pointermove", (e) => { const r = cv.getBoundingClientRect(); px = (e.clientX - r.left) / r.width; }, { passive: true });
    host.addEventListener("pointerleave", () => { px = -1; });
    btn.addEventListener("click", () => { flash = (performance.now() - t0) / 1000; });
    window.addEventListener("resize", () => { fit(); run(); });
    document.addEventListener("visibilitychange", run);
    reduce.addEventListener?.("change", run);
    if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(host);
    fit(); run();
  };

  // ---------------------------------------------------------------- your system: one main download, the other platform as a small option
  // Without this script both cards show in full. With it, the visitor's system leads (and the hero button downloads straight away when that
  // build is signed: the generator only writes data-dl-<os> for a signed or notarised file) and the other platform shrinks to one row.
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
      const mainBtn = $(".btn", card);
      if (mainBtn) spectrumFor(mainBtn);
      const cards = $$(".cards > .card");
      const heroBtn = $(".hero .cta .btn");
      if (heroBtn && cards.length > 1) heroBtn.textContent = words[os];
      const direct = heroBtn && heroBtn.getAttribute(`data-dl-${os}`);
      if (direct) { heroBtn.setAttribute("href", direct); heroBtn.setAttribute("download", ""); }
      const otherOs = os === "mac" ? "win" : "mac", rest = $(`.card[data-os="${otherOs}"]`);
      if (rest && cards.length > 1) {
        card.parentElement.classList.add("focus");
        rest.classList.add("other");
        const toggle = document.createElement("button");
        toggle.type = "button"; toggle.className = "other-toggle"; toggle.textContent = words.details; toggle.setAttribute("aria-expanded", "false");
        const open = (on) => { rest.classList.toggle("open", on); toggle.setAttribute("aria-expanded", String(on)); toggle.textContent = on ? words.hide : words.details; };
        toggle.addEventListener("click", () => open(!rest.classList.contains("open")));
        rest.append(toggle);
        if (heroBtn && heroBtn.parentElement) {
          const alt = document.createElement("a");
          alt.className = "alt alt-dl"; alt.href = "#download"; alt.textContent = words.also[otherOs];
          alt.addEventListener("click", () => open(true));
          heroBtn.parentElement.append(alt);
        }
      }
    }
  }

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
