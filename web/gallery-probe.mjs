import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 700 });
await page.goto("https://steam.zhili-he.top/", { waitUntil: "domcontentloaded", timeout: 90000 });
await new Promise((r) => setTimeout(r, 6000));
await page.evaluate(() => document.querySelector('[data-band="10"]')?.scrollIntoView({ block: "center" }));
await new Promise((r) => setTimeout(r, 2000));
const n = await page.$('[data-band="10"] .note');
if (n) await n.screenshot({ path: "gallery-cards.png" });
console.log("done");
await browser.close();
