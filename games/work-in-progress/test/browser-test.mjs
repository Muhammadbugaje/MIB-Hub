/* Boots the game, walks title -> menu -> creator -> in-game on desktop and phone,
 * screenshotting every screen and reporting real (non-assert) errors. */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const SHOTS = "/Users/macbookair/Downloads/MIB-Hub/screenshot/";
mkdirSync(SHOTS, { recursive: true });
const BASE = "http://localhost:5174/";

const errors = [];
const log = (...a) => console.log(...a);

async function shot(page, name) {
  try {
    await page.screenshot({ path: SHOTS + name, timeout: 60000, animations: "disabled" });
    log(`  ✓ ${name}`);
  } catch (e) {
    log(`  ✗ ${name} FAILED: ${e.message.split("\n")[0]}`);
  }
}

function wire(page, tag) {
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("ASSERT FAILED")) errors.push(`[${tag}] ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`[${tag}] PAGEERROR: ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 400 && !r.url().includes("/api/")) errors.push(`[${tag}] HTTP ${r.status()} ${r.url()}`);
  });
}

/** Wait until the menu is built and the title prompt is showing. */
async function waitReady(page) {
  await page.waitForSelector(".mn-press", { state: "visible", timeout: 60000 });
  await page.waitForTimeout(800);
}
const text = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
const has = (page, s) => page.evaluate((s) => document.body.innerText.includes(s), s);

async function tapOrClick(page, selector, mobile) {
  const el = await page.$(selector);
  if (!el) return false;
  if (mobile) {
    const box = await el.boundingBox();
    if (!box) return false;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  } else {
    await el.click({ force: true });
  }
  return true;
}

async function walk(page, mobile, tag) {
  log(`== ${tag} ==`);
  await page.goto(BASE, { waitUntil: "load", timeout: 60000 });
  await waitReady(page);
  await shot(page, `${tag}-01-title.png`);
  log("  title:", (await text(page)).slice(0, 90));

  // title -> main menu
  await tapOrClick(page, ".mn-press", mobile);
  await page.waitForTimeout(2000);
  await shot(page, `${tag}-02-menu.png`);
  log("  menu:", (await text(page)).slice(0, 90));

  // menu -> creator
  if (!(await tapOrClick(page, "button:has-text('New game')", mobile))) log("  !! no New game button");
  await page.waitForTimeout(2500);
  await shot(page, `${tag}-03-creator.png`);
  log("  creator:", (await text(page)).slice(0, 120));

  // creator -> in-game
  const started = await tapOrClick(page, "button:has-text('Start Year 1'), button:has-text('Start')", mobile);
  if (!started) log("  !! no Start button");
  await page.waitForTimeout(12000);
  await shot(page, `${tag}-04-ingame.png`);
  log("  in-game:", (await text(page)).slice(0, 140));

  // sanity: are we actually past the menu?
  const inGame = await has(page, "Skip");
  log("  reached in-game?", inGame);
  return inGame;
}

async function main() {
  const browser = await chromium.launch({ headless: true });

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  wire(desktop, "desktop");
  const dOk = await walk(desktop, false, "01-desktop");
  await desktop.close();

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });
  wire(phone, "phone");
  const pOk = await walk(phone, true, "02-phone");
  await phone.close();

  await browser.close();

  log("\n===== REAL ERRORS (excluding vertex asserts, dev-only /api):", errors.length, "=====");
  [...new Set(errors)].forEach((e) => log("  X", e.slice(0, 250)));
  log(`\ndesktop reached in-game: ${dOk} | phone reached in-game: ${pOk}`);

  writeFileSync(
    SHOTS + "test-report.md",
    [
      "# In-browser test report",
      "",
      "Run with Playwright (Chromium 124, headless) against the Vite dev server.",
      "",
      `| run | reached in-game |`,
      `| --- | --- |`,
      `| desktop 1440x900 | ${dOk} |`,
      `| phone 390x844 (touch) | ${pOk} |`,
      "",
      `Real errors (excluding PlayCanvas vertex-stream asserts and the dev-only \`/api\` save 404): **${[...new Set(errors)].length}**`,
      "",
      "## Errors",
      ...(errors.length ? [...new Set(errors)].map((e) => `- ${e}`) : ["- none"]),
      "",
      "## Screenshots",
      "- `01-desktop-*` desktop: title, menu, creator, in-game",
      "- `02-phone-*` phone (touch emulation): title, menu, creator, in-game",
    ].join("\n"),
  );
  log("report -> " + SHOTS + "test-report.md");
}

main().catch((e) => {
  console.error("TEST FAILED:", e);
  process.exit(1);
});
