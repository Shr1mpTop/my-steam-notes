import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new", args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 3000 });
await page.goto(process.argv[2] || "http://192.168.0.104:8082/?v=probe", { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 4000));
const out = await page.evaluate(() => ({
  err: (window).__stageErr || null,
  rows: document.querySelectorAll(".band .band-row").length,
  pageH: document.querySelector("#root")?.offsetHeight,
  scrollH: document.documentElement.scrollHeight,
  canvasSize: (() => { const c = document.querySelector("canvas"); return c ? [c.width, c.height] : null; })(),
}));
console.log(JSON.stringify(out));
await browser.close();
