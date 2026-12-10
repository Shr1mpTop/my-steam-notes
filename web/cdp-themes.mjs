import puppeteer from "puppeteer-core";

/* theme-system round 1: cycle paper→txt→forest→pixel, verify data-theme,
   forest visuals (tokens/fern/sprout), txt phosphor intact, persistence */
const url = process.argv[2] || "http://localhost:5199/my-steam-notes/";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 1200 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 4500));

const themeState = () => page.evaluate(() => ({
  attr: document.documentElement.dataset.theme,
  btn: document.querySelector(".txt-toggle")?.textContent,
  bodyBg: getComputedStyle(document.body).backgroundColor,
  ink: getComputedStyle(document.body).color,
}));
console.log("initial:", JSON.stringify(await themeState()));

// cycle T key: paper → txt → forest → pixel → paper
const cycle = async () => {
  await page.keyboard.press("t");
  await new Promise((r) => setTimeout(r, 700));
  return themeState();
};
console.log("→txt:", JSON.stringify(await cycle()));
const f = await cycle();
console.log("→forest:", JSON.stringify(f));
// forest fern layer on note wash
const fern = await page.evaluate(() => {
  const el = document.querySelector(".note");
  const cs = getComputedStyle(el, "::before");
  return { bgImg: cs.backgroundImage.slice(0, 60), layers: cs.backgroundImage.split("url(").length - 1 };
});
console.log("fern:", JSON.stringify(fern));
await page.screenshot({ path: "theme-forest.png", clip: { x: 0, y: 0, width: 1500, height: 1200 } });

console.log("→pixel:", JSON.stringify(await cycle()));
console.log("→paper:", JSON.stringify(await cycle()));

// persistence: set forest, reload, expect forest
await page.evaluate(() => {
  localStorage.setItem("sketch.theme", "forest");
});
await page.reload({ waitUntil: "domcontentloaded" });
await new Promise((r) => setTimeout(r, 3500));
console.log("after reload:", JSON.stringify(await themeState()));
await page.evaluate(() => localStorage.setItem("sketch.theme", "paper"));

// txt theme still phosphor
await page.keyboard.press("t"); // paper→txt
await new Promise((r) => setTimeout(r, 700));
const txt = await page.evaluate(() => {
  const c = getComputedStyle(document.querySelector('[data-band="01"] .heat-cells .hc')).backgroundColor;
  const body = getComputedStyle(document.body).backgroundColor;
  return { cell: c, body };
});
console.log("txt phosphor:", JSON.stringify(txt));
await browser.close();
console.log("done");
