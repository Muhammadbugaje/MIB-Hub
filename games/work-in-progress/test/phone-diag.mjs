/* Precise phone diagnosis: which screen is visible, what is on top, do handlers fire. */
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
});

page.on("pageerror", (e) => console.log("  PAGEERROR:", e.message));

await page.goto("http://localhost:5174/", { waitUntil: "load", timeout: 60000 });
await page.waitForTimeout(9000);

const probe = () =>
  page.evaluate(() => {
    const screens = [...document.querySelectorAll("[id], .mn-screen, .screen, div")].filter((d) => {
      const st = getComputedStyle(d);
      return st.display !== "none" && st.visibility !== "hidden" && d.id;
    });
    const visibleIds = screens.map((d) => d.id).filter(Boolean);
    // what is on top at the middle of the viewport and at the New game button
    const btn = [...document.querySelectorAll("button")].find((b) => b.innerText.includes("New game"));
    let btnInfo = null;
    if (btn) {
      const r = btn.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      btnInfo = {
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        onTop: top ? `${top.tagName}.${top.className}` : null,
        isTheButton: top === btn || btn.contains(top),
        parentChain: (() => {
          const c = [];
          let n = btn;
          while (n && n !== document.body) { c.push(`${n.tagName}${n.id ? "#" + n.id : ""}.${String(n.className).split(" ")[0]}`); n = n.parentElement; }
          return c.join(" < ");
        })(),
      };
    }
    return { visibleIds, btnInfo };
  });

console.log("== after load ==");
console.log(JSON.stringify(await probe(), null, 1));

// instrument: log every showScreen / click on buttons
await page.evaluate(() => {
  window.__log = [];
  document.addEventListener(
    "click",
    (e) => {
      const t = e.target;
      window.__log.push(`click on ${t.tagName}.${String(t.className).split(" ")[0]} "${(t.innerText || "").slice(0, 20)}"`);
    },
    true,
  );
  document.addEventListener("touchstart", (e) => {
    const t = e.target;
    window.__log.push(`touchstart on ${t.tagName}.${String(t.className).split(" ")[0]} "${(t.innerText || "").slice(0, 20)}"`);
  }, true);
});

// 1. tap the title
console.log("\n== tap title (195,422) ==");
await page.touchscreen.tap(195, 422);
await page.waitForTimeout(2000);
console.log(JSON.stringify(await probe(), null, 1));

// 2. tap New game at its real centre
const info = (await probe()).btnInfo;
if (info) {
  const cx = info.rect.x + info.rect.w / 2;
  const cy = info.rect.y + info.rect.h / 2;
  console.log(`\n== tap New game (${cx},${cy}) ==`);
  await page.touchscreen.tap(cx, cy);
  await page.waitForTimeout(2500);
  console.log(JSON.stringify(await probe(), null, 1));
} else {
  console.log("\n!! New game button not found");
}

console.log("\n== event log ==");
console.log((await page.evaluate(() => window.__log)).join("\n"));

await browser.close();
