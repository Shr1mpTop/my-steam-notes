import puppeteer from "puppeteer-core";

/* crayon verification: per-game cell/chip/telegraph colors + ink reverts */
const url = process.argv[2] || "http://localhost:5199/my-steam-notes/";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 1400 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 5000));

const light = await page.evaluate(() => {
  const g = (sel, prop) => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : null; };
  // sample the first 8 game chips in the tally
  const tally = [...document.querySelectorAll('[data-band="01"] .day-tally .dg')].slice(0, 6).map((el) => ({
    text: el.textContent.slice(0, 18), color: getComputedStyle(el).color,
  }));
  // distinct cell colors across ME row + a friend row
  const cells = [...document.querySelectorAll('[data-band="01"] .ledger:not(.is-me) .heat-cells .hc')]
    .map((el) => getComputedStyle(el).backgroundColor)
    .filter((c) => c !== "rgba(33, 32, 28, 1)" && c.startsWith("rgb("));
  return {
    tally,
    distinctCellColors: [...new Set(cells)].length,
    cellSample: cells.slice(0, 5),
    band02letters: g('[data-band="02"] .bh-title .ch', "color"),
    cbarLadder: g('[data-band="03"] .cbar i', "backgroundColor"),
    heroN: g('[data-band="01"] .heat-stats .hero .n', "color"),
    wireGm: g('[data-band="02"] .wire-row .gm', "color"),
    washNote: g(".note", "backgroundColor", "::before"),
  };
});
console.log(JSON.stringify(light, null, 1));

// telegraph gm colors (two different games → two colors)
await page.evaluate(() => document.querySelector('[data-band="02"]')?.scrollIntoView({ block: "start" }));
await new Promise((r) => setTimeout(r, 700));
const wire = await page.evaluate(() =>
  [...document.querySelectorAll('[data-band="02"] .Telegraph-wire, [data-band="02"] .wire-row .gm')].slice(0, 4)
    .map((el) => ({ t: el.textContent.slice(0, 22), c: getComputedStyle(el).color })),
);
console.log("WIRE", JSON.stringify(wire));

const heat = await page.$('[data-band="01"]');
if (heat) await heat.screenshot({ path: "crayon-01.png" });

await page.evaluate(() => document.documentElement.classList.add("txt-mode"));
await new Promise((r) => setTimeout(r, 700));
const txt = await page.evaluate(() => {
  const c = getComputedStyle(document.querySelector('[data-band="01"] .heat-cells .hc')).backgroundColor;
  const gm = getComputedStyle(document.querySelector('[data-band="02"] .wire-row .gm')).color;
  const dg = getComputedStyle(document.querySelector('[data-band="01"] .day-tally .dg')).color;
  return { cell: c, gm, dg };
});
console.log("TXT", JSON.stringify(txt));
await browser.close();
console.log("done");
