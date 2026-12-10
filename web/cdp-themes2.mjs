import puppeteer from "puppeteer-core";

/* round-2 verification: forest vine leaves + pixel dungeon foundations */
const url = process.argv[2] || "http://localhost:5199/my-steam-notes/";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 1100 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 5500));

// forest: leaves along the vine
await page.evaluate(() => { localStorage.setItem("sketch.theme", "forest"); });
await page.reload({ waitUntil: "domcontentloaded" });
await new Promise((r) => setTimeout(r, 5500));
const forest = await page.evaluate(() => ({
  attr: document.documentElement.dataset.theme,
  bodyBg: getComputedStyle(document.body).backgroundColor,
  noteWash: getComputedStyle(document.querySelector(".note"), "::before").backgroundImage.slice(0, 40),
}));
console.log("FOREST", JSON.stringify(forest));
await page.screenshot({ path: "th-forest.png" });

// pixel: dungeon
await page.evaluate(() => { localStorage.setItem("sketch.theme", "pixel"); });
await page.reload({ waitUntil: "domcontentloaded" });
await new Promise((r) => setTimeout(r, 5500));
const px = await page.evaluate(() => {
  const g = (sel, prop) => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : null; };
  return {
  attr: document.documentElement.dataset.theme,
  bodyBg: getComputedStyle(document.body).backgroundColor,
  fontLoaded: document.fonts.check('12px "Fusion Pixel"'),
  noteFont: g(".note-title", "fontFamily")?.slice(0, 40),
  roughHidden: g(".note .rough-frame", "display"),
  noteRadius: g(".note", "borderRadius"),
  noteBorder: g(".note", "border"),
  imgFilter: g(".self-ava", "filter")?.slice(0, 60) ?? "(avatar not rendered this load)",
  canvasHidden: g(".stage-canvas", "display"),
  cellShadow: g('[data-band="01"] .heat-cells .hc', "boxShadow")?.slice(0, 40),
  };
});
console.log("PIXEL", JSON.stringify(px, null, 1));
await page.screenshot({ path: "th-pixel.png" });
await browser.close();
console.log("done");
