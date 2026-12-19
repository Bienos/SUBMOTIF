// Renders the share card: node tools/og/render.js  ->  site/assets/og.png, site/assets/og.pl.png (1200x630).
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const file = "file://" + path.resolve(__dirname, "card.html");
  for (const [q, out] of [["", "og.png"], ["?pl", "og.pl.png"]]) {
    await p.goto(file + q); await p.waitForSelector("body[data-ready]");
    await p.screenshot({ path: path.resolve(__dirname, "../../site/assets", out) });
    console.log("wrote site/assets/" + out);
  }
  await b.close();
})();
