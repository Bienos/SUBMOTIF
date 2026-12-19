// Renders the landing page's techno sketch (site/jam.js) offline in headless Chromium and measures it (ADR-085).
// Usage: node tools/jam_render.js <out-dir>
// Writes one WAV per vibe (8 bars of loop) and one for the Drop (2 bars, 4-bar build, 8-bar drop) and prints, for each:
// peak, RMS, clipped samples, RMS per frequency band and the stereo side level below 150 Hz (the low end should be mono).
// It uses the page's ?jamdebug hook, which runs the same scheduler and voices into an OfflineAudioContext.
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../site");
const out = path.resolve(process.argv[2] || "jam-renders");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".json": "application/json" };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
    if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
  }).listen(0);
  const port = srv.address().port;
  const b = await chromium.launch();
  const p = await b.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(String(e))); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.goto(`http://127.0.0.1:${port}/index.html?jamdebug`); await p.waitForFunction(() => window.__jam);
  const jobs = [["warehouse", 8, false], ["hypnotic", 8, false], ["dub", 8, false], ["acid", 8, false], ["detroit", 8, false], ["peak", 8, false], ["hard", 8, false], ["peak", 2, true]];
  for (const [vibe, bars, drop] of jobs) {
    const r = await p.evaluate(([v, n, d]) => window.__jam.render(v, n, d), [vibe, bars, drop]);
    const name = `jam-${vibe}${drop ? "-drop" : ""}.wav`;
    fs.writeFileSync(path.join(out, name), Buffer.from(r.wav, "base64"));
    console.log(name, JSON.stringify(r.metrics));
  }
  if (errors.length) { console.log("page errors:", errors); process.exitCode = 1; }
  await b.close(); srv.close();
})();
