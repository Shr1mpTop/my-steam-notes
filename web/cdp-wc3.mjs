import puppeteer from "puppeteer-core";

/* round-3 verification: grain-filtered washes, masthead palette swipe,
   pigment clips (canvas overlay → viewport shots), dossier scroll bounds */
const url = process.argv[2] || "http://localhost:5199/my-steam-notes/";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 1200 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 6000)); // stage loads on idle

// masthead with the palette swipe
await page.screenshot({ path: "wc3-mast.png", clip: { x: 0, y: 0, width: 1500, height: 220 } });

// band 03 region — huang clips + letters, composited canvas included
await page.evaluate(() => window.scrollTo(0, document.querySelector('[data-band="03"]').offsetTop - 60));
await new Promise((r) => setTimeout(r, 900));
await page.screenshot({ path: "wc3-b03.png" });

// dossier: wash inside the box, no horizontal scroll growth
await page.evaluate(() => window.scrollTo(0, 0));
await page.click('[data-band="01"] .ledger:not(.is-me) .heat-row');
await new Promise((r) => setTimeout(r, 2500));
const dos = await page.evaluate(() => {
  const d = document.querySelector(".dossier");
  return { scrollW: d.scrollWidth, clientW: d.clientWidth, hScroll: d.scrollWidth > d.clientWidth, washFiltered: getComputedStyle(d, "::before").filter };
});
console.log("DOSSIER", JSON.stringify(dos));
await page.keyboard.press("Escape");
await new Promise((r) => setTimeout(r, 500));

// txt-mode: masthead swipe hidden
await page.evaluate(() => document.documentElement.classList.add("txt-mode"));
await new Promise((r) => setTimeout(r, 700));
const txt = await page.evaluate(() => ({ swipe: getComputedStyle(document.querySelector(".mast-title .h1"), "::after").display }));
console.log("TXT", JSON.stringify(txt));
await page.evaluate(() => document.documentElement.classList.remove("txt-mode"));

// dossier screenshot for the record (scroll bounds visual)
await page.click('[data-band="01"] .ledger:not(.is-me) .heat-row');
await new Promise((r) => setTimeout(r, 2200));
const dm = await page.$(".dossier");
if (dm) await dm.screenshot({ path: "wc3-dossier.png" });
await browser.close();
console.log("done");
