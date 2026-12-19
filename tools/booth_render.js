// Renders the landing page's DJ booth tracks (site/booth.js, ADR-109) offline in headless Chromium and measures them.
// Usage: node tools/booth_render.js <out-dir> [--main] [track-id ...]   (--main: only the main-section renders)
// For each track writes booth-<style>-<id>-main.wav (16 bars of the main section) and booth-<style>-<id>-drop.wav (the last 8 bars of
// the break into 8 bars of the drop), and prints peak, RMS and clipped samples. Compare the main renders with real tracks using
// tools/jam_compare.py (name the references seg-<style>-*.wav). Uses the page's ?boothdebug hook: the same Deck class and voices,
// rendered into an OfflineAudioContext, so what is measured is what plays (without the mixer's EQ and FX, at unity).
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../site");
const out = path.resolve(process.argv[2] || "booth-renders");
const args = process.argv.slice(3), mainOnly = args.includes("--main"), only = args.filter((a) => a !== "--main");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".json": "application/json" };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
    if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
  }).listen(0);
  const b = await chromium.launch();
  const p = await b.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(String(e))); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.goto(`http://127.0.0.1:${srv.address().port}/index.html?boothdebug`); await p.waitForFunction(() => window.__booth);
  const tracks = await p.evaluate(() => window.__booth.TRACKS.map((t) => ({ id: t.id, style: t.style })));
  for (const t of tracks) {
    if (only.length && !only.includes(t.id)) continue;
    const start = await p.evaluate((st) => { const B = window.__booth, ss = B.secStart(B.STYLES[st]); return Object.fromEntries(B.SECS.map((s, i) => [s, ss[i]])); }, t.style);
    for (const [part, from, bars] of [["main", start.main + 8, 16], ["drop", start.drop - 8, 16]].slice(0, mainOnly ? 1 : 2)) {
      const r = await p.evaluate(([id, f, n]) => window.__booth.render(id, f, n), [t.id, from, bars]);
      const name = `booth-${t.style}-${t.id}-${part}.wav`;
      fs.writeFileSync(path.join(out, name), Buffer.from(r.wav, "base64"));
      console.log(name, JSON.stringify(r.metrics));
    }
  }
  if (errors.length) { console.log("page errors:", errors); process.exitCode = 1; }
  await b.close(); srv.close();
})();
