import puppeteer from "puppeteer-core";

/* mobile 480px + txt-mode + dossier day-label + select option checks */
const url = process.argv[2] || "http://localhost:5199/my-steam-notes/";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 2600 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 4500));

// dossier day-label: click first friend row on 昨天
await page.click('.daybar .seg button:nth-of-type(2)');
await new Promise((r) => setTimeout(r, 3000));
await page.click('[data-band="01"] .ledger:not(.is-me) .heat-row');
await new Promise((r) => setTimeout(r, 2500));
const dossier = await page.evaluate(() => ({
  heading: document.querySelector(".dossier .dossier-sec")?.textContent,
  label: document.querySelector(".dossier .heat-row .hn")?.textContent,
}));
console.log("dossier:", JSON.stringify(dossier));
await page.keyboard.press("Escape");
await new Promise((r) => setTimeout(r, 600));

// select option inventory
const opts = await page.evaluate(() =>
  [...document.querySelectorAll('[data-band="01"] .day-select option')].map((o) => o.textContent),
);
console.log("select options:", JSON.stringify(opts));

// txt-mode screenshot of band 01
await page.evaluate(() => document.documentElement.classList.add("txt-mode"));
await new Promise((r) => setTimeout(r, 1200));
const heat = await page.$('[data-band="01"]');
await heat.screenshot({ path: "heat-txtmode.png" });
console.log("txt-mode shot saved");

// mobile 480
await page.setViewport({ width: 430, height: 2200 });
await page.evaluate(() => document.documentElement.classList.remove("txt-mode"));
await new Promise((r) => setTimeout(r, 1500));
const heat2 = await page.$('[data-band="01"]');
await heat2.screenshot({ path: "heat-mobile.png" });
const m = await page.evaluate(() => {
  const hn = document.querySelector('[data-band="01"] .note .heat-row .hn');
  const dg = document.querySelector('[data-band="01"] .day-games');
  return { hnW: hn ? Math.round(hn.getBoundingClientRect().width) : null, dgPad: dg ? getComputedStyle(dg).paddingLeft : null };
});
console.log("mobile metrics:", JSON.stringify(m));
await browser.close();
