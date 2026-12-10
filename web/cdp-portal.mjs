import puppeteer from "puppeteer-core";

/* portal verification: band 10 renders, click a scene, splat canvas draws */
const url = process.argv[2] || "http://localhost:5199/my-steam-notes/";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 120)));
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 4500));

await page.evaluate(() => document.querySelector('[data-band="10"]')?.scrollIntoView({ block: "center" }));
await new Promise((r) => setTimeout(r, 900));
const band = await page.evaluate(() => ({
  exists: !!document.querySelector('[data-band="10"]'),
  cards: document.querySelectorAll('[data-band="10"] .portal-card').length,
  rail10: !!document.querySelector('.band-rail button[title="PORTAL"]'),
}));
console.log("BAND10", JSON.stringify(band));

// open luigi (smallest, fastest in software WebGL)
await page.click('[data-band="10"] .portal-card');
await new Promise((r) => setTimeout(r, 6000));
const view = await page.evaluate(() => {
  const ov = document.querySelector(".splat-overlay");
  const canvas = document.querySelector(".splat-host canvas");
  const status = document.querySelector(".splat-hud .sh-status")?.textContent;
  return {
    overlay: !!ov,
    canvas: !!canvas,
    canvasSize: canvas ? [canvas.width, canvas.height] : null,
    status,
  };
});
console.log("VIEWER", JSON.stringify(view));
await page.screenshot({ path: "portal-luigi.png" });
console.log("pageerrors:", JSON.stringify(errors));
await browser.close();
console.log("done");
