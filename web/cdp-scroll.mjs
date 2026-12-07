import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new", args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 900 });
await page.goto(process.argv[2] || "http://192.168.0.104:8082/?v=scrolled", { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 3500));
await page.evaluate(() => window.scrollTo(0, 2200));
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: process.argv[3] || "scrolled.png" });
await browser.close();
