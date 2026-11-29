/**
 * Task 6 apply — visual check of WebP houses at max zoom (Chromium + WebKit mobile).
 * Camera pans so main house and dog house stay in frame.
 */
import { chromium, webkit } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(root, "..");
// Outside web/test-results — Playwright wipes that directory before e2e runs.
const outDir = join(repo, ".tools/decoration-task6-apply/shots");
mkdirSync(outDir, { recursive: true });

const COLLECTIONS = [
  "floresta_encantada",
  "jardim_oriental",
  "mundo_dos_doces",
  "planeta_alienigena",
  "terra_vulcanica",
  "tropical",
];

const CATALOG = [
  { id: "default", category: "MAIN_HOUSE", name: "Casa clássica", price: "0", currency: "GOLD", available: true, classic: true },
  { id: "default", category: "DOG_HOUSE", name: "Casinha clássica", price: "0", currency: "GOLD", available: true, classic: true },
  { id: "default", category: "FENCE", name: "Cerca clássica", price: "0", currency: "GOLD", available: true, classic: true },
  ...COLLECTIONS.flatMap((id) => [
    { id, category: "MAIN_HOUSE", name: `Casa ${id}`, price: "750000", currency: "GOLD", available: true, classic: false },
    { id, category: "DOG_HOUSE", name: `Casinha ${id}`, price: "250000", currency: "GOLD", available: true, classic: false },
    { id, category: "FENCE", name: `Cerca ${id}`, price: "350000", currency: "GOLD", available: true, classic: false },
  ]),
];

const tile = {
  column: 0, row: 0, unlocked: true, state: "GRASS", stage: 0, season: 1, seasons: 1,
  watered: false, dry: false, paused: false, weeds: false, insects: 0, fertilized: false,
  harvestRevision: "1", remainingSeconds: 0, temporaryRemainingSeconds: 0,
};

function farm(id) {
  return {
    owner: "alice", name: "Alice", own: true, revision: "1",
    serverTime: "2026-11-21T12:00:00Z", coins: "5000000", greenCoins: "5",
    level: 1, currentXp: "0", xpToNext: "25", avatarSelected: true,
    seedCounts: {}, fertilizers: {}, feed: {}, animals: [], missions: [],
    activeBackgroundId: id,
    ownedBackgroundIds: ["default", ...COLLECTIONS],
    activeMainHouseId: id,
    ownedMainHouseIds: ["default", ...COLLECTIONS],
    activeDogHouseId: id,
    ownedDogHouseIds: ["default", ...COLLECTIONS],
    activeFenceId: id,
    ownedFenceIds: ["default", ...COLLECTIONS],
    decorationCatalog: CATALOG,
    tiles: [tile],
  };
}

async function waitForServer(url, ms = 30000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status === 404) return;
    } catch { /* */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`server not ready: ${url}`);
}

async function enter(page) {
  await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
  const alice = page.getByRole("button", { name: "Testar como Alice" });
  try {
    await alice.waitFor({ state: "visible", timeout: 3000 });
    await alice.click();
  } catch { /* */ }
  await page.locator("#game").waitFor({ state: "visible" });
  await page.waitForTimeout(500);
}

async function maxZoomAndFrameHouses(page) {
  const approx = page.getByRole("button", { name: "Aproximar" });
  for (let i = 0; i < 16; i++) {
    if (!(await approx.isVisible().catch(() => false))) break;
    await approx.click({ force: true });
    await page.waitForTimeout(50);
  }
  // Pan so dog (x~410) and main (x~735) stay visible: drag canvas rightward a bit on mobile.
  const canvas = page.locator("#farm");
  const box = await canvas.boundingBox();
  if (box) {
    const sx = box.x + box.width * 0.55;
    const sy = box.y + box.height * 0.4;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx - box.width * 0.12, sy + box.height * 0.05, { steps: 12 });
    await page.mouse.up();
  }
  await page.waitForTimeout(350);
}

async function shoot(browserType, label) {
  const browser = await browserType.launch();
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
  });
  let current = farm(COLLECTIONS[0]);
  await page.route("http://127.0.0.1:8080/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/health") return route.fulfill({ json: { development: true } });
    if (path === "/v1/catalog") {
      return route.fulfill({ json: { crops: [], animals: [], fertilizers: [], feedPrices: {}, vip: { greenPrice: 100 } } });
    }
    if (path === "/v1/request-id") return route.fulfill({ json: { requestId: crypto.randomUUID() } });
    if (path === "/v1/me/farm") return route.fulfill({ json: current });
    if (path === "/v1/friends") return route.fulfill({ json: [] });
    if (path.startsWith("/v1/push/")) return route.fulfill({ status: 503, json: { error: "Disabled" } });
    return route.fulfill({ status: 404, json: { error: "missing" } });
  });

  const dir = join(outDir, label);
  mkdirSync(dir, { recursive: true });

  for (const id of COLLECTIONS) {
    current = farm(id);
    await enter(page);
    await page.clock.install({ time: new Date("2026-11-21T12:00:00") });
    await maxZoomAndFrameHouses(page);
    await page.screenshot({ path: join(dir, `${id}-houses-maxzoom.png`), animations: "disabled" });
  }

  // Rapid switch through all collections (cache prune stress)
  for (const id of COLLECTIONS) {
    current = farm(id);
    await page.reload({ waitUntil: "domcontentloaded" });
    try {
      await page.getByRole("button", { name: "Testar como Alice" }).click({ timeout: 1500 });
    } catch { /* */ }
    await page.locator("#game").waitFor({ state: "visible" });
    await page.waitForTimeout(200);
  }
  await page.screenshot({ path: join(dir, `after-six-switches.png`), animations: "disabled" });
  await browser.close();
}

const serve = spawn(process.execPath, [join(root, "scripts", "serve.mjs")], {
  cwd: root,
  stdio: ["ignore", "pipe", "pipe"],
});
try {
  await waitForServer("http://127.0.0.1:5173/");
  await shoot(chromium, "chromium-mobile");
  await shoot(webkit, "webkit-mobile");
  console.log("apply shots written to", outDir);
} finally {
  serve.kill("SIGTERM");
}
