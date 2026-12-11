import puppeteer from "puppeteer-core";
import { writeFileSync, appendFileSync } from "node:fs";

/* render every portal scene headlessly and save a 320px jpeg thumb into
   public/scenes/thumbs/. Logs stream to cdp-thumbs.log (pwsh pipes buffer),
   and each scene is raced against a hard timeout so nothing hangs the batch. */
const url = process.argv[2] || "http://localhost:5199/my-steam-notes/";
const only = process.argv[3]; // optional title filter — render a single scene
const log = (m) => { const line = `${new Date().toISOString().slice(11, 19)} ${m}`; console.log(line); appendFileSync("cdp-thumbs.log", line + "\n"); };

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });

const withTimeout = (p, ms, label) => Promise.race([
  p,
  new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} timeout ${ms}ms`)), ms)),
]);

const SCENES = [
  ["luigi.ply", "Luigi's Mansion", 9000],
  ["bicycle-7k-mini.splat", "Bicycle Rack", 14000],
  ["counter-7k.splat", "The Counter", 18000],
  ["kitchen-7k.splat", "The Kitchen", 20000],
  ["playroom-7k.splat", "The Playroom", 20000],
  ["room-7k.splat", "The Living Room", 18000],
  ["bonsai-7k.splat", "Bonsai", 18000],
  ["garden-7k.splat", "The Garden", 60000],
];

for (const [file, title, settle] of SCENES) {
  if (only && title !== only) continue;
  try {
    const name = file.replace(/\.\w+$/, "");
    log(`--- ${title} ---`);
    await withTimeout(page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }), 50000, "goto");
    await new Promise((r) => setTimeout(r, 4000));
    await page.evaluate(() => document.querySelector('[data-band="10"]')?.scrollIntoView({ block: "center" }));
    await new Promise((r) => setTimeout(r, 700));
    const clicked = await page.evaluate((t) => {
      const cards = [...document.querySelectorAll('[data-band="10"] .portal-card')];
      const card = cards.find((c) => c.textContent.includes(t));
      if (!card) return false;
      card.click();
      return true;
    }, title);
    if (!clicked) { log(`MISS ${title}`); continue; }
    let loaded = false;
    for (let i = 0; i < 45; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      const st = await page.evaluate(() => document.querySelector(".splat-hud .sh-status")?.textContent ?? "");
      if (st.includes("drag")) { loaded = true; break; }
    }
    log(`${title} loaded=${loaded}`);
    await new Promise((r) => setTimeout(r, settle));
    // document-clip capture: the fixed overlay lives at viewportY+scrollY in
    // document coords; element.screenshot's scrollIntoView races the overlay
    const rect = await page.evaluate(() => {
      const h = document.querySelector(".splat-host");
      if (!h) return null;
      const r = h.getBoundingClientRect();
      return { x: r.x, y: r.y + window.scrollY, width: r.width, height: r.height };
    });
    if (!rect) { log(`NO HOST ${title}`); continue; }
    const shot = await page.screenshot({ type: "png", clip: rect, captureBeyondViewport: false });
    const b64 = await page.evaluate(async (dataUrl) => {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = dataUrl; });
      const c = document.createElement("canvas");
      c.width = 320;
      c.height = 200;
      c.getContext("2d").drawImage(img, 0, 0, 320, 200);
      return c.toDataURL("image/jpeg", 0.8);
    }, `data:image/png;base64,${shot.toString("base64")}`);
    if (b64) {
      writeFileSync(`public/scenes/thumbs/${name}.jpg`, Buffer.from(b64.split(",")[1], "base64"));
      log(`OK ${title} -> ${name}.jpg`);
    } else {
      log(`NO CANVAS ${title}`);
    }
    await page.keyboard.press("Escape");
    await new Promise((r) => setTimeout(r, 1000));
  } catch (err) {
    log(`FAIL ${title}: ${String(err).slice(0, 120)}`);
    // recover the page for the next scene
    try { await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }); } catch { /* next goto retries anyway */ }
  }
}
await browser.close();
log("thumbs done");
