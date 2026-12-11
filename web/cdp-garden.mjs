import puppeteer from "puppeteer-core";

/* garden cloud-scene streaming (HF, 134MB progressive) + forest fireflies */
const url = process.argv[2] || "https://steam.zhili-he.top/?theme=forest";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
await new Promise((r) => setTimeout(r, 7000));

const band = await page.evaluate(() => ({
  cards: document.querySelectorAll('[data-band="10"] .portal-card').length,
  garden: [...document.querySelectorAll('[data-band="10"] .portal-card .pc-meta')].some((el) => el.textContent.includes("云端")),
  fireflies: null,
}));
console.log("BAND10", JSON.stringify(band));

// open the garden card (last one) — streams from HF
await page.evaluate(() => document.querySelector('[data-band="10"] .portal-card:nth-last-of-type(1)')?.scrollIntoView({ block: "center" }));
await new Promise((r) => setTimeout(r, 600));
await page.evaluate(() => {
  const cards = [...document.querySelectorAll('[data-band="10"] .portal-card')];
  cards.find((c) => c.textContent.includes("Garden"))?.click();
});
// progressive load of 134MB from HF — give it a generous window
await new Promise((r) => setTimeout(r, 25000));
const view = await page.evaluate(() => ({
  status: document.querySelector(".splat-hud .sh-status")?.textContent,
  canvas: !!document.querySelector(".splat-host canvas"),
  splatsDrawn: (() => { try { return document.querySelectorAll(".splat-host canvas").length; } catch { return 0; } })(),
}));
console.log("GARDEN", JSON.stringify(view));
await page.screenshot({ path: "portal-garden.png" });

// forest fireflies: count visible ember points via pixel sample? — just screenshot band 01 area
await page.keyboard.press("Escape");
await new Promise((r) => setTimeout(r, 800));
await page.screenshot({ path: "forest-ff.png", clip: { x: 0, y: 0, width: 1400, height: 900 } });
await browser.close();
console.log("done");
