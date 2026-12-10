import puppeteer from "puppeteer-core";

/* watercolor round-1 verification: band 01 light, bands 04-07 (mid-page
   pigments), txt-mode purity, mobile strip */
const url = process.argv[2] || "http://localhost:5199/my-steam-notes/";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 2400 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 5000));

const shot = async (sel, path) => {
  const el = await page.$(sel);
  if (!el) { console.log("MISS", sel); return; }
  await el.screenshot({ path });
};
await shot('[data-band="01"]', "wc-01.png");

// scroll to mid bands and capture 04..07 region
await page.evaluate(() => document.querySelector('[data-band="04"]')?.scrollIntoView({ block: "start" }));
await new Promise((r) => setTimeout(r, 1200));
await page.screenshot({ path: "wc-mid.png", clip: { x: 0, y: 0, width: 1500, height: 2400 } });

// pigment inventory: each note's computed --pig
const pigs = await page.evaluate(() =>
  [...document.querySelectorAll(".note[class*='pig-']")].map((n) => {
    const cs = getComputedStyle(n);
    return `${[...n.classList].find((c) => c.startsWith("pig-"))}: ${cs.getPropertyValue("--pig").trim()} | wash=${cs.getPropertyValue("--pig-w").trim()}`;
  }),
);
console.log(pigs.join("\n"));

// txt-mode purity: no wash pseudo rendered, cells phosphor
await page.evaluate(() => document.documentElement.classList.add("txt-mode"));
await new Promise((r) => setTimeout(r, 800));
const txt = await page.evaluate(() => {
  const note = document.querySelector('.note.pig-qing');
  const pseudo = getComputedStyle(note, "::before").display;
  const cell = getComputedStyle(document.querySelector('[data-band="01"] .heat-cells .hc')).backgroundColor;
  const legend = getComputedStyle(document.querySelector('[data-band="01"] .heat-legend .hc')).backgroundColor;
  const hero = getComputedStyle(document.querySelector('[data-band="01"] .heat-stats .hero .n')).color;
  return { washDisplay: pseudo, cell, legend, hero };
});
console.log("txt-mode:", JSON.stringify(txt));
await shot('[data-band="01"]', "wc-txtmode.png");
await page.evaluate(() => document.documentElement.classList.remove("txt-mode"));

// mobile filmstrip
await page.setViewport({ width: 430, height: 2200 });
await new Promise((r) => setTimeout(r, 1200));
await shot('[data-band="01"]', "wc-mobile.png");
const strip = await page.evaluate(() => {
  const s = document.querySelector('[data-band="01"] .daystrip');
  const chips = [...s.querySelectorAll(".daychip")];
  return { chips: chips.length, scrollable: s.scrollWidth > s.clientWidth, on: s.querySelector(".daychip.on")?.textContent };
});
console.log("strip:", JSON.stringify(strip));
await browser.close();
