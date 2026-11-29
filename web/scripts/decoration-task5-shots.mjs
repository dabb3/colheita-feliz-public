/**
 * Task 5 — evidências das 6 coleções (desktop Chromium + mobile WebKit).
 * Requer build:local. Saída: web/test-results/decoration-task5/
 * Usage: npm run shots:decorations-task5
 */
import { chromium, webkit } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test-results", "decoration-task5");
mkdirSync(outDir, { recursive: true });

const COLLECTIONS = [
  { id: "floresta_encantada", label: "floresta_encantada", name: "Floresta Encantada" },
  { id: "jardim_oriental", label: "jardim_oriental", name: "Jardim Oriental" },
  { id: "mundo_dos_doces", label: "mundo_dos_doces", name: "Mundo dos Doces" },
  { id: "planeta_alienigena", label: "planeta_alienigena", name: "Planeta Alienígena" },
  { id: "terra_vulcanica", label: "terra_vulcanica", name: "Terra Vulcânica" },
  { id: "tropical", label: "tropical", name: "Tropical" },
];

const CATALOG = [
  { id: "default", category: "MAIN_HOUSE", name: "Casa clássica", price: "0", currency: "GOLD", available: true, classic: true },
  { id: "default", category: "DOG_HOUSE", name: "Casinha clássica", price: "0", currency: "GOLD", available: true, classic: true },
  { id: "default", category: "FENCE", name: "Cerca clássica", price: "0", currency: "GOLD", available: true, classic: true },
  ...COLLECTIONS.flatMap((c) => [
    { id: c.id, category: "MAIN_HOUSE", name: `Casa ${c.name}`, price: "750000", currency: "GOLD", available: true, classic: false },
    { id: c.id, category: "DOG_HOUSE", name: `Casinha ${c.name}`, price: "250000", currency: "GOLD", available: true, classic: false },
    { id: c.id, category: "FENCE", name: `Cerca ${c.name}`, price: "350000", currency: "GOLD", available: true, classic: false },
  ]),
];

const tile = {
  column: 0, row: 0, unlocked: true, state: "GRASS", stage: 0, season: 1, seasons: 1,
  watered: false, dry: false, paused: false, weeds: false, insects: 0, fertilized: false,
  harvestRevision: "1", remainingSeconds: 0, temporaryRemainingSeconds: 0,
};

function ownedIds() {
  return ["default", ...COLLECTIONS.map((c) => c.id)];
}

function baseFarm(overrides = {}) {
  return {
    owner: "alice",
    name: "Alice",
    own: true,
    revision: "1",
    serverTime: "2026-11-21T12:00:00Z",
    coins: "5000000",
    greenCoins: "5",
    level: 1,
    currentXp: "0",
    xpToNext: "25",
    avatarSelected: true,
    seedCounts: { nabo: 2 },
    fertilizers: {},
    feed: {},
    animals: [],
    missions: [],
    activeBackgroundId: "default",
    ownedBackgroundIds: ["default", ...COLLECTIONS.map((c) => c.id)],
    activeMainHouseId: "default",
    ownedMainHouseIds: ownedIds(),
    activeDogHouseId: "default",
    ownedDogHouseIds: ownedIds(),
    activeFenceId: "default",
    ownedFenceIds: ownedIds(),
    decorationCatalog: CATALOG,
    tiles: [tile],
    ...overrides,
  };
}

const PERIODS = {
  day: "2026-11-21T12:00:00",
  sunset: "2026-11-21T17:30:00",
  night: "2026-11-21T22:00:00",
};

async function waitForServer(url, ms = 30000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status === 404) return;
    } catch { /* retry */ }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`server not ready: ${url}`);
}

async function waitFarmReady(page) {
  await page.locator("#game").waitFor({ state: "visible" });
  await page.locator("#wallet").filter({ hasText: /Alice|Bob/ }).waitFor();
  await page.waitForTimeout(600);
}

async function enterFarm(page) {
  await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
  const alice = page.getByRole("button", { name: "Testar como Alice" });
  try {
    await alice.waitFor({ state: "visible", timeout: 3000 });
    await alice.click();
  } catch { /* auto-login */ }
  await waitFarmReady(page);
}

async function reloadWithPeriod(page, period) {
  await page.clock.install({ time: new Date(PERIODS[period]) });
  await page.reload({ waitUntil: "domcontentloaded" });
  const alice = page.getByRole("button", { name: "Testar como Alice" });
  try {
    await alice.waitFor({ state: "visible", timeout: 2000 });
    await alice.click();
  } catch { /* auto-login */ }
  await waitFarmReady(page);
}

async function openDecorations(page, tab) {
  const more = page.locator("#more");
  if (await more.isVisible()) await more.click();
  await page.locator("#decorations").click({ force: true });
  await page.locator("#modal-title").filter({ hasText: "Decorações" }).waitFor();
  if (tab) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await page.waitForTimeout(350);
  }
}

async function waitFencePreview(page) {
  await page.waitForFunction(() => {
    const canvas = document.querySelector(".decoration-fence-canvas");
    if (!(canvas instanceof HTMLCanvasElement) || canvas.width < 2) return false;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 8 && (data[i] || data[i + 1] || data[i + 2])) return true;
    return false;
  }, { timeout: 5000 });
}

function collectionDir(device, id) {
  const dir = join(outDir, id, device);
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function shoot(browserType, device, viewport, mobile) {
  const browser = await browserType.launch();
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: mobile ? 2 : 1,
    hasTouch: mobile,
  });

  let farm = baseFarm();
  let visitFarm = null;

  await page.route("http://127.0.0.1:8080/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/health") return route.fulfill({ json: { development: true } });
    if (path === "/v1/catalog") {
      return route.fulfill({
        json: { crops: [], animals: [], fertilizers: [], feedPrices: {}, vip: { greenPrice: 100 } },
      });
    }
    if (path === "/v1/request-id") return route.fulfill({ json: { requestId: crypto.randomUUID() } });
    if (path === "/v1/me/farm") return route.fulfill({ json: farm });
    if (path === "/v1/friends") return route.fulfill({ json: [{ id: "bob", name: "Bob" }] });
    if (path === "/v1/farms/bob/visit" && visitFarm) return route.fulfill({ json: visitFarm });
    if (path.startsWith("/v1/push/")) return route.fulfill({ status: 503, json: { error: "Disabled" } });
    return route.fulfill({ status: 404, json: { error: "missing" } });
  });

  await enterFarm(page);
  await page.clock.install({ time: new Date(PERIODS.day) });
  await page.waitForTimeout(400);

  for (const collection of COLLECTIONS) {
    const dir = collectionDir(device, collection.id);
    farm = baseFarm({
      activeBackgroundId: collection.id,
      activeMainHouseId: collection.id,
      activeDogHouseId: collection.id,
      activeFenceId: collection.id,
    });
    await reloadWithPeriod(page, "day");
    await page.screenshot({ path: join(dir, "full-day.png"), animations: "disabled" });
  }

  // Menus com catálogo completo
  const menus = collectionDir(device, "_menus");
  farm = baseFarm({
    activeBackgroundId: "mundo_dos_doces",
    activeMainHouseId: "mundo_dos_doces",
    activeDogHouseId: "mundo_dos_doces",
    activeFenceId: "mundo_dos_doces",
  });
  await reloadWithPeriod(page, "day");
  await openDecorations(page, "Casas");
  await page.screenshot({ path: join(menus, "casas.png"), animations: "disabled" });
  await page.getByRole("tab", { name: "Casas do cachorro", exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(menus, "casinhas.png"), animations: "disabled" });
  await page.getByRole("tab", { name: "Cercas", exact: true }).click();
  await waitFencePreview(page);
  await page.screenshot({ path: join(menus, "cercas.png"), animations: "disabled" });
  await page.keyboard.press("Escape");

  // Misto: categorias de coleções diferentes
  const mixed = collectionDir(device, "_mixed");
  farm = baseFarm({
    activeBackgroundId: "tropical",
    activeMainHouseId: "floresta_encantada",
    activeDogHouseId: "jardim_oriental",
    activeFenceId: "terra_vulcanica",
  });
  await reloadWithPeriod(page, "day");
  await page.screenshot({ path: join(mixed, "categorias-diferentes.png"), animations: "disabled" });

  // Visita amigo
  const visit = collectionDir(device, "_visit");
  visitFarm = {
    owner: "bob",
    name: "Bob",
    own: false,
    revision: "1",
    serverTime: "2026-11-21T12:00:00Z",
    coins: "0",
    greenCoins: "0",
    level: 1,
    currentXp: "0",
    xpToNext: "25",
    avatarSelected: true,
    seedCounts: {},
    fertilizers: {},
    feed: {},
    animals: [],
    missions: [],
    activeBackgroundId: "planeta_alienigena",
    activeMainHouseId: "planeta_alienigena",
    activeDogHouseId: "planeta_alienigena",
    activeFenceId: "planeta_alienigena",
    tiles: [tile],
  };
  const more = page.locator("#more");
  if (await more.isVisible()) await more.click();
  await page.locator("#friends").click({ force: true });
  await page.getByRole("button", { name: "Visitar fazenda" }).click();
  await page.locator("#wallet").filter({ hasText: "Bob" }).waitFor({ timeout: 5000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(visit, "amigo-planeta-alienigena.png"), animations: "disabled" });

  await browser.close();
}

const serve = spawn(process.execPath, [join(root, "scripts", "serve.mjs")], {
  cwd: root,
  stdio: ["ignore", "pipe", "pipe"],
});
try {
  await waitForServer("http://127.0.0.1:5173/");
  await shoot(chromium, "desktop", { width: 1280, height: 800 }, false);
  await shoot(webkit, "mobile", { width: 390, height: 844 }, true);
  console.log(`shots written to ${outDir}`);
} finally {
  serve.kill("SIGTERM");
}
