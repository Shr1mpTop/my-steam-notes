import puppeteer from "puppeteer-core";
import { writeFileSync } from "node:fs";

/* kitchen debug: screenshots at t=6s/16s/30s after opening the portal */
const url = process.argv[2] ?? "http://localhost:5199/my-steam-notes/";
const title = process.argv[3] ?? "Kitchen";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 4000));
await page.evaluate(() => document.querySelector('[data-band="10"]')?.scrollIntoView({ block: "center" }));
await new Promise((r) => setTimeout(r, 700));
await page.evaluate((t) => {
  const cards = [...document.querySelectorAll('[data-band="10"] .portal-card')];
  cards.find((c) => c.textContent.includes(t))?.click();
}, title);
for (const t of [6, 16, 30]) {
  await new Promise((r) => setTimeout(r, t === 6 ? 6000 : 10000));
  const st = await page.evaluate(() => ({
    status: document.querySelector(".splat-hud .sh-status")?.textContent,
    canvasH: document.querySelector(".splat-host canvas")?.height,
    rect: (() => { const h = document.querySelector(".splat-host"); const r = h?.getBoundingClientRect(); return r ? { x: r.x, y: r.y + window.scrollY, width: r.width, height: r.height } : null; })(),
  }));
  console.log(`t=${t}s`, JSON.stringify(st));
  // captureBeyondViewport:false keeps the clip viewport-relative — the
  // fixed overlay lives in the viewport, not the document flow
  if (st.rect) await page.screenshot({ path: `dbg-scene-${t}.png`, clip: st.rect, captureBeyondViewport: false });
}
await browser.close();
console.log("done");
