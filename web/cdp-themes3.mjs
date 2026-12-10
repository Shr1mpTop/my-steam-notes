import puppeteer from "puppeteer-core";

/* round-3: fewer rope nails, quest headers, mobile audit, paper sanity */
const url = process.argv[2] || "http://localhost:5199/my-steam-notes/";
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: "new",
  args: ["--disable-gpu", "--no-first-run", "--force-prefers-reduced-motion"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 1000 });

// desktop forest — rope with 5 nails
await page.goto(url + "?theme=forest", { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 6000));
await page.screenshot({ path: "r3-forest.png" });

// desktop pixel — quest headers
await page.goto(url + "?theme=pixel", { waitUntil: "domcontentloaded", timeout: 60000 });
await new Promise((r) => setTimeout(r, 5000));
const pxHead = await page.evaluate(() => {
  const no = document.querySelector('[data-band="01"] .band-no');
  const rule = document.querySelector('[data-band="01"] .bh-rule');
  return { noBorder: getComputedStyle(no).border, ruleH: getComputedStyle(rule).height, ruleBg: getComputedStyle(rule).backgroundImage.slice(0, 40) };
});
console.log("QUEST", JSON.stringify(pxHead));
await page.screenshot({ path: "r3-pixel.png" });

// mobile 430 forest + pixel + paper
await page.setViewport({ width: 430, height: 900 });
for (const th of ["forest", "pixel", "paper"]) {
  await page.goto(url + "?theme=" + th, { waitUntil: "domcontentloaded", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 4500));
  const m = await page.evaluate(() => {
    const chip = document.querySelector('[data-band="01"] .daychip');
    const hc = document.querySelector('[data-band="01"] .heat-cells .hc');
    const strip = document.querySelector('[data-band="01"] .daystrip');
    return {
      chipW: chip ? Math.round(chip.getBoundingClientRect().width) : null,
      hcH: hc ? Math.round(hc.getBoundingClientRect().height) : null,
      stripScroll: strip ? strip.scrollWidth >= strip.clientWidth : null,
      hScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  console.log(th, JSON.stringify(m));
  await page.screenshot({ path: `r3-m-${th}.png` });
}
await browser.close();
console.log("done");
