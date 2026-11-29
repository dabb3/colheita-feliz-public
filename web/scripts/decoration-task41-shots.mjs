/**
 * Task 4.1 — evidências visuais da coleção completa Mundo dos Doces.
 * Requer build:local. Saída: web/test-results/decoration-task4.1/
 */
import { chromium, webkit } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test-results", "decoration-task4.1");
mkdirSync(outDir, { recursive: true });

const CATALOG = [
  { id: "default", category: "MAIN_HOUSE", name: "Casa clássica", price: "0", currency: "GOLD", available: true, classic: true },
  { id: "mundo_dos_doces", category: "MAIN_HOUSE", name: "Casa Mundo dos Doces", price: "750000", currency: "GOLD", available: true, classic: false },
  { id: "default", category: "DOG_HOUSE", name: "Casinha clássica", price: "0", currency: "GOLD", available: true, classic: true },
  { id: "mundo_dos_doces", category: "DOG_HOUSE", name: "Casinha Mundo dos Doces", price: "250000", currency: "GOLD", available: true, classic: false },
  { id: "default", category: "FENCE", name: "Cerca clássica", price: "0", currency: "GOLD", available: true, classic: true },
  { id: "mundo_dos_doces", category: "FENCE", name: "Cerca Mundo dos Doces", price: "350000", currency: "GOLD", available: true, classic: false },
];

const tile = {
  column: 0, row: 0, unlocked: true, state: "GRASS", stage: 0, season: 1, seasons: 1,
  watered: false, dry: false, paused: false, weeds: false, insects: 0, fertilized: false,
  harvestRevision: "1", remainingSeconds: 0, nominalRemainingSeconds: 0,
};

const PERIODS = {
  day: "2026-11-21T12:00:00",
  sunset: "2026-11-21T17:30:00",
  night: "2026-11-21T22:00:00",
};

function baseFarm(overrides = {}) {
  return {
    owner: "alice",
    name: "Alice",
    own: true,
    revision: "1",
    serverTime: "2026-11-21T12:00:00Z",
    coins: "2000000",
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
    activeBackgroundId: "mundo_dos_doces",
    ownedBackgroundIds: ["default", "mundo_dos_doces", "savana"],
    activeMainHouseId: "mundo_dos_doces",
    ownedMainHouseIds: ["default", "mundo_dos_doces"],
    activeDogHouseId: "mundo_dos_doces",
    ownedDogHouseIds: ["default", "mundo_dos_doces"],
    activeFenceId: "mundo_dos_doces",
    ownedFenceIds: ["default", "mundo_dos_doces"],
    decorationCatalog: CATALOG,
    tiles: [tile],
    ...overrides,
  };
}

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
  await page.waitForTimeout(700);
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

async function panToFence(page) {
  const canvas = page.locator("#farm");
  const box = await canvas.boundingBox();
  if (!box) return;
  const startX = box.x + box.width * 0.35;
  const startY = box.y + box.height * 0.45;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX - box.width * 0.35, startY - box.height * 0.05, { steps: 18 });
  await page.mouse.up();
  await page.waitForTimeout(400);
}

async function shoot(browserType, label, viewport, mobile) {
  const browser = await browserType.launch();
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: mobile ? 2 : 1,
    hasTouch: mobile,
  });

  let farm = baseFarm({
    activeBackgroundId: "default",
    activeMainHouseId: "default",
    activeDogHouseId: "default",
    activeFenceId: "default",
  });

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
    if (path === "/v1/farms/bob/visit") {
      return route.fulfill({
        json: {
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
          activeBackgroundId: "mundo_dos_doces",
          activeMainHouseId: "mundo_dos_doces",
          activeDogHouseId: "mundo_dos_doces",
          activeFenceId: "mundo_dos_doces",
          tiles: [tile],
        },
      });
    }
    if (path === "/v1/me/actions") {
      const body = route.request().postDataJSON();
      if (body?.action === "BUY_DECORATION") {
        const price = body.category === "MAIN_HOUSE" ? 750000 : body.category === "DOG_HOUSE" ? 250000 : 350000;
        const coins = String(Math.max(0, Number(farm.coins) - price));
        if (body.category === "MAIN_HOUSE") {
          farm = {
            ...farm,
            revision: String(Number(farm.revision) + 1),
            coins,
            ownedMainHouseIds: ["default", "mundo_dos_doces"],
            activeMainHouseId: "mundo_dos_doces",
          };
        } else if (body.category === "DOG_HOUSE") {
          farm = {
            ...farm,
            revision: String(Number(farm.revision) + 1),
            coins,
            ownedDogHouseIds: ["default", "mundo_dos_doces"],
            activeDogHouseId: "mundo_dos_doces",
          };
        } else {
          farm = {
            ...farm,
            revision: String(Number(farm.revision) + 1),
            coins,
            ownedFenceIds: ["default", "mundo_dos_doces"],
            activeFenceId: "mundo_dos_doces",
          };
        }
        return route.fulfill({
          json: { result: { success: true, message: "Decoração adquirida." }, farm },
        });
      }
      return route.fulfill({ json: { result: { success: true, message: "ok" }, farm } });
    }
    if (path.startsWith("/v1/push/")) return route.fulfill({ status: 503, json: { error: "Disabled" } });
    return route.fulfill({ status: 404, json: { error: "missing" } });
  });

  await enterFarm(page);
  await page.clock.install({ time: new Date(PERIODS.day) });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(outDir, `${label}-classic-day.png`), animations: "disabled" });

  farm = baseFarm();
  await reloadWithPeriod(page, "day");
  await page.screenshot({ path: join(outDir, `${label}-mundo-full-day.png`), animations: "disabled" });

  await page.clock.setFixedTime(new Date(PERIODS.sunset));
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(outDir, `${label}-mundo-full-sunset.png`), animations: "disabled" });

  await page.clock.setFixedTime(new Date(PERIODS.night));
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(outDir, `${label}-mundo-full-night.png`), animations: "disabled" });

  if (mobile) {
    await page.clock.setFixedTime(new Date(PERIODS.day));
    await page.waitForTimeout(300);
    await panToFence(page);
    await page.screenshot({ path: join(outDir, `${label}-mundo-fence-camera.png`), animations: "disabled" });
  }

  await openDecorations(page, "Casas do cachorro");
  await page.screenshot({ path: join(outDir, `${label}-menu-casinhas-mundo.png`), animations: "disabled" });
  await page.keyboard.press("Escape");

  // Fluxo comercial: disponível → confirmação → insuficiente → adquirido/equipado
  farm = baseFarm({
    coins: "800000",
    ownedMainHouseIds: ["default"],
    ownedDogHouseIds: ["default", "mundo_dos_doces"],
    ownedFenceIds: ["default", "mundo_dos_doces"],
    activeMainHouseId: "default",
    activeDogHouseId: "mundo_dos_doces",
    activeFenceId: "mundo_dos_doces",
  });
  await reloadWithPeriod(page, "day");
  await openDecorations(page, "Casas");
  await page.getByRole("button", { name: "Próximo item" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(outDir, `${label}-buy-available.png`), animations: "disabled" });
  await page.getByRole("button", { name: /Comprar e aplicar/ }).click();
  await page.getByRole("button", { name: "Confirmar compra" }).waitFor();
  await page.screenshot({ path: join(outDir, `${label}-buy-confirm.png`), animations: "disabled" });
  await page.getByRole("button", { name: "Cancelar" }).click();

  farm = { ...farm, coins: "100000" };
  await page.keyboard.press("Escape");
  await reloadWithPeriod(page, "day");
  await openDecorations(page, "Casas");
  await page.getByRole("button", { name: "Próximo item" }).click();
  await page.getByRole("button", { name: "Ouro insuficiente" }).waitFor();
  await page.screenshot({ path: join(outDir, `${label}-buy-insufficient.png`), animations: "disabled" });
  await page.keyboard.press("Escape");

  farm = baseFarm({
    coins: "2000000",
    ownedMainHouseIds: ["default"],
    ownedDogHouseIds: ["default"],
    ownedFenceIds: ["default"],
    activeMainHouseId: "default",
    activeDogHouseId: "default",
    activeFenceId: "default",
  });
  await reloadWithPeriod(page, "day");
  await openDecorations(page, "Casas");
  await page.getByRole("button", { name: "Próximo item" }).click();
  await page.getByRole("button", { name: /Comprar e aplicar/ }).click();
  await page.getByRole("button", { name: "Confirmar compra" }).click();
  await page.getByText("Equipado", { exact: true }).waitFor({ timeout: 5000 });
  await page.screenshot({ path: join(outDir, `${label}-buy-equipped.png`), animations: "disabled" });
  await page.keyboard.press("Escape");

  const more = page.locator("#more");
  if (await more.isVisible()) await more.click();
  await page.locator("#friends").click({ force: true });
  await page.getByRole("button", { name: "Visitar fazenda" }).click();
  await page.locator("#wallet").filter({ hasText: "Bob" }).waitFor({ timeout: 5000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(outDir, `${label}-visit-amigo-full.png`), animations: "disabled" });

  await browser.close();
}

const serve = spawn(process.execPath, [join(root, "scripts", "serve.mjs")], {
  cwd: root,
  stdio: ["ignore", "pipe", "pipe"],
});
try {
  await waitForServer("http://127.0.0.1:5173/");
  await shoot(chromium, "desktop-chromium", { width: 1280, height: 800 }, false);
  await shoot(webkit, "mobile-webkit", { width: 390, height: 844 }, true);
  console.log(`shots written to ${outDir}`);
} finally {
  serve.kill("SIGTERM");
}
