import puppeteer from "puppeteer-core";

/* screenshot probe for the Presence Heat day-ledger redesign.
   usage: node cdp-heat.mjs <url> <out.png> [dayIdx] [width]
   dayIdx: pill index to click (0=今天 1=昨天 2=前天), or "prev"/"next" for arrows */
const url = process.argv[2] || "http://localhost:5199/my-steam-notes/";
const out = process.argv[3] || "heat-shot.png";
const dayIdx = process.argv[4] || "";
const width = Number(process.argv[5] || 1500);

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width, height: 2600 });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 5000));

// navigate the ledger if asked, then wait until rows actually land
const nav = async (selector) => {
  await page.click(selector);
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const n = await page.$$eval('[data-band="01"] .ledger', (els) => els.length).catch(() => 0);
    if (n > 0) break;
  }
};
if (dayIdx === "prev" || dayIdx === "next") {
  await nav(`.day-arrow[aria-label="${dayIdx} day"]`);
} else if (["0", "1", "2"].includes(dayIdx)) {
  await nav(`.daybar .seg button:nth-of-type(${Number(dayIdx) + 1})`);
}

const heat = await page.$('[data-band="01"]');
if (!heat) { console.log("NO BAND 01"); await browser.close(); process.exit(1); }
// screenshot the whole band 01 (may exceed viewport — full element capture)
await heat.screenshot({ path: out });
const info = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('[data-band="01"] .ledger')];
  const tally = document.querySelector('[data-band="01"] .day-tally');
  const sel = document.querySelector('[data-band="01"] .day-select');
  return {
    ledgerRows: rows.length,
    chipRows: document.querySelectorAll('[data-band="01"] .day-games').length,
    tallyChips: tally ? tally.querySelectorAll(".dg").length : 0,
    selectValue: sel ? sel.selectedOptions[0]?.textContent : null,
    bandTitle: document.querySelector('[data-band="01"] .bh-title')?.textContent,
    totalCells: document.querySelectorAll('[data-band="01"] .heat-row .ht').length,
    bandH: Math.round(document.querySelector('[data-band="01"]')?.getBoundingClientRect().height ?? 0),
  };
});
console.log(JSON.stringify(info));
await browser.close();
