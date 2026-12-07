import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new", args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 3000 });
await page.goto(process.argv[2] || "http://192.168.0.104:8082/?v=probe", { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 4000));
const out = await page.evaluate(() => {
  const rows = [];
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    const bottom = r.bottom + window.scrollY;
    if (bottom > 4950 && r.height < 6000) {
      rows.push({ tag: el.tagName, cls: String(el.className).slice(0, 40), bottom: Math.round(bottom), h: Math.round(r.height) });
    }
  }
  return { scrollH: document.documentElement.scrollHeight, rootH: document.querySelector("#root")?.offsetHeight, past: rows.slice(0, 14) };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
