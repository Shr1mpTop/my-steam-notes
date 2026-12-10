import puppeteer from "puppeteer-core";

/* round-2 verification: band letters/no/rule, cbar fill, spark color,
   chips border, dossier wash — light + txt-mode */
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

const light = await page.evaluate(() => {
  const g = (sel, prop, pseudo) => { const el = document.querySelector(sel); return el ? getComputedStyle(el, pseudo)[prop] : null; };
  const ch = document.querySelector('[data-band="02"] .bh-title .ch');
  return {
    band02letters: ch ? getComputedStyle(ch).color : null,
    band02no: g('[data-band="02"] .band-no', "color"),
    band02rule: g('[data-band="02"] .bh-rule', "backgroundImage"),
    cbarLadder: g('[data-band="03"] .cbar i', "backgroundColor"),
    sparkDai: g('[data-band="04"] .spark', "color"),
    wireGm: g('[data-band="02"] .wire-row .gm', "color"),
    rkTop: g('[data-band="03"] .ladder-row .rk.top', "color"),
    chipBorder: g('[data-band="01"] .day-games .dg', "borderColor"),
    chipText: g('[data-band="01"] .day-games .dg', "color"),
    count: g('[data-band="01"] .note-title .count', "color"),
    dossierWash: g(".dossier", "display", "::before"),
  };
});
console.log("LIGHT", JSON.stringify(light, null, 1));

// open dossier to check wash renders
await page.click('[data-band="01"] .ledger:not(.is-me) .heat-row');
await new Promise((r) => setTimeout(r, 2500));
const dos = await page.evaluate(() => {
  const d = document.querySelector(".dossier");
  if (!d) return null;
  const cs = getComputedStyle(d, "::before");
  return { cls: d.className, wash: cs.content !== "none" && cs.display !== "none", pig: cs.getPropertyValue("--pig").trim() };
});
console.log("DOSSIER", JSON.stringify(dos));
await page.keyboard.press("Escape");

await page.evaluate(() => document.documentElement.classList.add("txt-mode"));
await new Promise((r) => setTimeout(r, 800));
const txt = await page.evaluate(() => {
  const g = (sel, prop, pseudo) => { const el = document.querySelector(sel); return el ? getComputedStyle(el, pseudo)[prop] : null; };
  return {
    band02letters: g('[data-band="02"] .bh-title .ch', "color"),
    band02no: g('[data-band="02"] .band-no', "color"),
    cbarLadder: g('[data-band="03"] .cbar i', "backgroundColor"),
    sparkDai: g('[data-band="04"] .spark', "color"),
    wireGm: g('[data-band="02"] .wire-row .gm', "color"),
    count: g('[data-band="01"] .note-title .count', "color"),
    wash01: g('.note.pig-qing', "display", "::before"),
  };
});
console.log("TXT", JSON.stringify(txt));

await page.evaluate(() => document.documentElement.classList.remove("txt-mode"));
await new Promise((r) => setTimeout(r, 600));
for (const sel of ['[data-band="02"]', '[data-band="07"]']) {
  const el = await page.$(sel);
  if (el) await el.screenshot({ path: sel.includes("02") ? "wc2-02.png" : "wc2-07.png" });
}
await browser.close();
console.log("shots saved");
