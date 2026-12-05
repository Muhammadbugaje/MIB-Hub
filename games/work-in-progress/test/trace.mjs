/* Trace the full pointer/touch event sequence on a phone tap. */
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

await page.evaluate(() => {
  window.__ev = [];
  const rec = (e) => {
    const t = e.target;
    window.__ev.push(
      `${e.type} target=${t.tagName}.${String(t.className).split(" ").join(".")} defaultPrevented=${e.defaultPrevented} cancelable=${e.cancelable}`,
    );
  };
  for (const ty of ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup", "click"]) {
    document.addEventListener(ty, rec, true); // capture: sees it first
    document.addEventListener(ty, rec, false); // bubble: sees defaultPrevented after handlers
  }
  // Report what is on top at the New game button
  const btn = [...document.querySelectorAll("button")].find((b) => b.innerText.includes("New game"));
  if (btn) {
    const r = btn.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    window.__ev.push(
      `PROBE button rect=${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}x${Math.round(r.height)} topAtCenter=${top ? top.tagName + "." + top.className : "null"} same=${top === btn} pointerEventsBtn=${getComputedStyle(btn).pointerEvents} pointerEventsTop=${top ? getComputedStyle(top).pointerEvents : "-"}`,
    );
  }
  // which .mn-screen is on top
  const screens = [...document.querySelectorAll(".mn-screen")];
  window.__ev.push(
    `SCREENS: ` +
      screens
        .map((s) => {
          const st = getComputedStyle(s);
          return `cls="${s.className}" display=${st.display} vis=${st.visibility} op=${st.opacity} z=${st.zIndex} pe=${st.pointerEvents}`;
        })
        .join(" || "),
  );
});

console.log("== probe (before any tap) ==");
console.log((await page.evaluate(() => window.__ev)).join("\n"));
await page.evaluate(() => (window.__ev = []));

console.log("\n== TAP title (195,422) ==");
await page.touchscreen.tap(195, 422);
await page.waitForTimeout(1500);
console.log((await page.evaluate(() => window.__ev)).join("\n"));
await page.evaluate(() => (window.__ev = []));

console.log("\n== TAP New game ==");
const box = await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((b) => b.innerText.includes("New game"));
  if (!btn) return null;
  const r = btn.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
if (box) {
  await page.touchscreen.tap(box.x, box.y);
  await page.waitForTimeout(1500);
  console.log((await page.evaluate(() => window.__ev)).join("\n"));
  const after = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").includes("Your fresher"));
  console.log("creator screen shown?", after);
} else console.log("button not found");

await browser.close();
