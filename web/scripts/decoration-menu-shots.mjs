/**
 * Visual regression helper for the Decorações menu (desktop Chromium + mobile WebKit).
 * Requires a prior `npm run build:local`. Writes into web/test-results/decoration-task3/.
 * Usage: npm run shots:decorations
 */
import { chromium, webkit } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "test-results", "decoration-task3");
mkdirSync(outDir, { recursive: true });

const farm = {
  owner: "alice",
  name: "Alice",
  own: true,
  revision: "1",
  serverTime: "2026-11-21T15:00:00Z",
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
  activeBackgroundId: "default",
  ownedBackgroundIds: ["default"],
  activeMainHouseId: "default",
  ownedMainHouseIds: ["default", "mundo_dos_doces"],
  activeDogHouseId: "default",
  ownedDogHouseIds: ["default", "mundo_dos_doces"],
  activeFenceId: "default",
  ownedFenceIds: ["default", "mundo_dos_doces"],
  decorationCatalog: [
    { id: "default", category: "MAIN_HOUSE", name: "Casa clássica", price: "0", currency: "GOLD", available: true, classic: true },
    { id: "mundo_dos_doces", category: "MAIN_HOUSE", name: "Casa Mundo dos Doces", price: "750000", currency: "GOLD", available: true, classic: false },
    { id: "default", category: "DOG_HOUSE", name: "Casinha clássica", price: "0", currency: "GOLD", available: true, classic: true },
    { id: "mundo_dos_doces", category: "DOG_HOUSE", name: "Casinha Mundo dos Doces", price: "250000", currency: "GOLD", available: true, classic: false },
    { id: "default", category: "FENCE", name: "Cerca clássica", price: "0", currency: "GOLD", available: true, classic: true },
    { id: "mundo_dos_doces", category: "FENCE", name: "Cerca Mundo dos Doces", price: "350000", currency: "GOLD", available: true, classic: false },
  ],
  tiles: [
    {
      column: 0,
      row: 0,
      unlocked: true,
      state: "GRASS",
      stage: 0,
      season: 1,
      seasons: 1,
      watered: false,
      dry: false,
      paused: false,
      weeds: false,
      insects: 0,
      fertilized: false,
      harvestRevision: "1",
      remainingSeconds: 0,
      nominalRemainingSeconds: 0,
    },
  ],
};

async function mockApi(page) {
  await page.route("http://127.0.0.1:8080/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/health") return route.fulfill({ json: { development: true } });
    if (path === "/v1/catalog") {
      return route.fulfill({
        json: { crops: [], animals: [], fertilizers: [], feedPrices: {}, vip: { greenPrice: 100 } },
      });
    }
    if (path === "/v1/request-id") return route.fulfill({ json: { requestId: "shot-1" } });
    if (path === "/v1/me/farm") return route.fulfill({ json: farm });
    if (path.startsWith("/v1/push/")) return route.fulfill({ status: 503, json: { error: "Disabled" } });
    return route.fulfill({ status: 404, json: { error: "missing" } });
  });
}

async function waitForServer(url, ms = 30000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status === 404) return;
    } catch {
      /* retry */
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`server not ready: ${url}`);
}

async function shoot(browserType, label, viewport) {
  const browser = await browserType.launch();
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: viewport.width < 500 ? 2 : 1,
  });
  await mockApi(page);
  await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Testar como Alice" }).click();
  await page.locator("#game").waitFor({ state: "visible" });
  await page.locator("#wallet").filter({ hasText: "Alice" }).waitFor();
  const more = page.locator("#more");
  if (await more.isVisible()) await more.click();
  await page.locator("#decorations").click({ force: true });
  await page.locator("#modal-title").filter({ hasText: "Decorações" }).waitFor();
  await page.screenshot({ path: join(outDir, `${label}-cenarios.png`), animations: "disabled" });
  for (const [tab, file] of [
    ["Casas", "casas"],
    ["Casas do cachorro", "cachorro"],
    ["Cercas", "cercas"],
  ]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    if (tab === "Cercas") {
      await page.waitForFunction(() => {
        const canvas = document.querySelector(".decoration-fence-canvas");
        if (!(canvas instanceof HTMLCanvasElement) || canvas.width < 2) return false;
        const ctx = canvas.getContext("2d");
        if (!ctx) return false;
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 8 && (data[i] || data[i + 1] || data[i + 2])) return true;
        return false;
      }, { timeout: 5000 });
    } else {
      await page.waitForTimeout(300);
    }
    await page.screenshot({ path: join(outDir, `${label}-${file}.png`), animations: "disabled" });
  }
  await browser.close();
}

const serve = spawn(process.execPath, [join(root, "scripts", "serve.mjs")], {
  cwd: root,
  stdio: ["ignore", "pipe", "pipe"],
});
try {
  await waitForServer("http://127.0.0.1:5173/");
  await shoot(chromium, "desktop-chromium", { width: 1280, height: 800 });
  await shoot(webkit, "mobile-webkit", { width: 390, height: 844 });
  console.log(`shots written to ${outDir}`);
} finally {
  serve.kill("SIGTERM");
}
