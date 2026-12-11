import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
await page.goto("http://localhost:5199/my-steam-notes/?theme=pixel", { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 6000));
const s = await page.evaluate(() => ({
  canvasShown: getComputedStyle(document.querySelector(".stage-canvas")).display,
  body: getComputedStyle(document.body).backgroundColor,
}));
console.log(JSON.stringify(s));
await page.screenshot({ path: "pixel-voxels.png" });
await browser.close();
console.log("done");
