/**
 * Task 6 — in-game + side-by-side visual comparison (Floresta Encantada houses only).
 * Routes variant files over catalog PNG URLs; does not modify catalogs or originals.
 *
 * Usage: node scripts/decoration-task6-shots.mjs  (expects build:local already done)
 */
import { chromium, webkit } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = join(root, "test-results/decoration-task6");
const varDir = join(base, "variants");
const shotDir = join(base, "shots");
const sideDir = join(base, "side-by-side");
const metricsDir = join(base, "metrics");
mkdirSync(shotDir, { recursive: true });
mkdirSync(sideDir, { recursive: true });
mkdirSync(metricsDir, { recursive: true });

const VARIANTS = [
  { id: "original-png-1536", main: "main-house.original-png-1536.png", dog: "dog-house.original-png-1536.png" },
  { id: "webp-lossless-1536", main: "main-house.webp-lossless-1536.webp", dog: "dog-house.webp-lossless-1536.webp" },
  { id: "webp-lossless-1200", main: "main-house.webp-lossless-1200.webp", dog: "dog-house.webp-lossless-1200.webp" },
  { id: "webp-lossless-900", main: "main-house.webp-lossless-900.webp", dog: "dog-house.webp-lossless-900.webp" },
  { id: "png-classic", main: "main-house.png-classic-600x400.png", dog: "dog-house.png-classic-320x213.png" },
];

const CATALOG = [
  { id: "default", category: "MAIN_HOUSE", name: "Casa clássica", price: "0", currency: "GOLD", available: true, classic: true },
  { id: "floresta_encantada", category: "MAIN_HOUSE", name: "Casa Floresta Encantada", price: "750000", currency: "GOLD", available: true, classic: false },
  { id: "default", category: "DOG_HOUSE", name: "Casinha clássica", price: "0", currency: "GOLD", available: true, classic: true },
  { id: "floresta_encantada", category: "DOG_HOUSE", name: "Casinha Floresta Encantada", price: "250000", currency: "GOLD", available: true, classic: false },
  { id: "default", category: "FENCE", name: "Cerca clássica", price: "0", currency: "GOLD", available: true, classic: true },
  { id: "floresta_encantada", category: "FENCE", name: "Cerca Floresta Encantada", price: "350000", currency: "GOLD", available: true, classic: false },
];

const tile = {
  column: 0, row: 0, unlocked: true, state: "GRASS", stage: 0, season: 1, seasons: 1,
  watered: false, dry: false, paused: false, weeds: false, insects: 0, fertilized: false,
  harvestRevision: "1", remainingSeconds: 0, temporaryRemainingSeconds: 0,
};

function farm() {
  return {
    owner: "alice", name: "Alice", own: true, revision: "1",
    serverTime: "2026-11-21T12:00:00Z", coins: "5000000", greenCoins: "5",
    level: 1, currentXp: "0", xpToNext: "25", avatarSelected: true,
    seedCounts: { nabo: 2 }, fertilizers: {}, feed: {}, animals: [], missions: [],
    activeBackgroundId: "floresta_encantada",
    ownedBackgroundIds: ["default", "floresta_encantada"],
    activeMainHouseId: "floresta_encantada",
    ownedMainHouseIds: ["default", "floresta_encantada"],
    activeDogHouseId: "floresta_encantada",
    ownedDogHouseIds: ["default", "floresta_encantada"],
    activeFenceId: "floresta_encantada",
    ownedFenceIds: ["default", "floresta_encantada"],
    decorationCatalog: CATALOG,
    tiles: [tile],
  };
}

function mime(path) {
  if (path.endsWith(".webp")) return "image/webp";
  return "image/png";
}

async function waitForServer(url, ms = 30000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status === 404) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`server not ready: ${url}`);
}

async function enterFarm(page) {
  await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
  const alice = page.getByRole("button", { name: "Testar como Alice" });
  try {
    await alice.waitFor({ state: "visible", timeout: 3000 });
    await alice.click();
  } catch { /* auto-login */ }
  await page.locator("#game").waitFor({ state: "visible" });
  await page.locator("#wallet").filter({ hasText: /Alice/ }).waitFor();
  await page.waitForTimeout(700);
}

async function maxZoom(page) {
  const approx = page.getByRole("button", { name: "Aproximar" });
  for (let i = 0; i < 16; i++) {
    if (await approx.isVisible().catch(() => false)) {
      await approx.click({ force: true });
      await page.waitForTimeout(60);
      continue;
    }
    const box = await page.locator("#farm").boundingBox();
    if (!box) break;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -600);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(350);
}

async function measureBrowserDecode(page, mainPath, dogPath) {
  return page.evaluate(async ({ mainUrl, dogUrl }) => {
    async function one(url) {
      const t0 = performance.now();
      const res = await fetch(url);
      const blob = await res.blob();
      const tFetch = performance.now();
      const bmp = await createImageBitmap(blob);
      const tDecode = performance.now();
      const out = {
        url,
        width: bmp.width,
        height: bmp.height,
        decodedRgbaBytes: bmp.width * bmp.height * 4,
        fetchMs: tFetch - t0,
        decodeMs: tDecode - tFetch,
        totalMs: tDecode - t0,
        measured: true,
      };
      bmp.close();
      return out;
    }
    return { main: await one(mainUrl), dog: await one(dogUrl) };
  }, {
    mainUrl: `http://127.0.0.1:5173/assets/classic/decorations/floresta_encantada/main-house.png?v=${Date.now()}`,
    dogUrl: `http://127.0.0.1:5173/assets/classic/decorations/floresta_encantada/dog-house.png?v=${Date.now() + 1}`,
  });
}

async function shootProfile(browserType, label, viewport, deviceScaleFactor, hasTouch = false) {
  const browser = await browserType.launch();
  const page = await browser.newPage({ viewport, deviceScaleFactor, hasTouch, isMobile: hasTouch });
  let current = VARIANTS[0];
  const browserMetrics = [];

  await page.route("http://127.0.0.1:8080/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/health") return route.fulfill({ json: { development: true } });
    if (path === "/v1/catalog") {
      return route.fulfill({ json: { crops: [], animals: [], fertilizers: [], feedPrices: {}, vip: { greenPrice: 100 } } });
    }
    if (path === "/v1/request-id") return route.fulfill({ json: { requestId: crypto.randomUUID() } });
    if (path === "/v1/me/farm") return route.fulfill({ json: farm() });
    if (path === "/v1/friends") return route.fulfill({ json: [] });
    if (path.startsWith("/v1/push/")) return route.fulfill({ status: 503, json: { error: "Disabled" } });
    return route.fulfill({ status: 404, json: { error: "missing" } });
  });

  await page.route("**/assets/classic/decorations/floresta_encantada/main-house.png*", async (route) => {
    const file = join(varDir, current.main);
    return route.fulfill({ body: readFileSync(file), contentType: mime(file) });
  });
  await page.route("**/assets/classic/decorations/floresta_encantada/dog-house.png*", async (route) => {
    const file = join(varDir, current.dog);
    return route.fulfill({ body: readFileSync(file), contentType: mime(file) });
  });

  await enterFarm(page);
  await page.clock.install({ time: new Date("2026-11-21T12:00:00") });
  await maxZoom(page);

  const out = join(shotDir, label);
  mkdirSync(out, { recursive: true });
  mkdirSync(join(out, "detail"), { recursive: true });

  for (const variant of VARIANTS) {
    current = variant;
    // force reload of images via farm refresh
    await page.reload({ waitUntil: "domcontentloaded" });
    const alice = page.getByRole("button", { name: "Testar como Alice" });
    try {
      await alice.waitFor({ state: "visible", timeout: 2000 });
      await alice.click();
    } catch { /* auto */ }
    await page.locator("#game").waitFor({ state: "visible" });
    await page.waitForTimeout(500);
    await maxZoom(page);

    const metrics = await measureBrowserDecode(page, variant.main, variant.dog);
    browserMetrics.push({ variant: variant.id, profile: label, dpr: deviceScaleFactor, ...metrics });

    await page.screenshot({
      path: join(out, `${variant.id}-full.png`),
      animations: "disabled",
    });

    // detail crops around house / dog (viewport-relative clips)
    const farmBox = await page.locator("#farm").boundingBox();
    if (farmBox) {
      // main house roughly center-right; dog left of it — clip regions
      await page.screenshot({
        path: join(out, "detail", `${variant.id}-main-house.png`),
        animations: "disabled",
        clip: {
          x: farmBox.x + farmBox.width * 0.42,
          y: farmBox.y + farmBox.height * 0.18,
          width: Math.min(farmBox.width * 0.42, viewport.width - 20),
          height: Math.min(farmBox.height * 0.55, viewport.height - 20),
        },
      });
      await page.screenshot({
        path: join(out, "detail", `${variant.id}-dog-house.png`),
        animations: "disabled",
        clip: {
          x: farmBox.x + farmBox.width * 0.18,
          y: farmBox.y + farmBox.height * 0.28,
          width: Math.min(farmBox.width * 0.28, viewport.width - 20),
          height: Math.min(farmBox.height * 0.40, viewport.height - 20),
        },
      });
    }
  }

  await browser.close();
  return browserMetrics;
}

function sideBySideHtml() {
  const cards = VARIANTS.map((v) => `
    <section>
      <h2>${v.id}</h2>
      <div class="pair">
        <figure><img src="../variants/${v.main}" alt="main ${v.id}"><figcaption>main-house</figcaption></figure>
        <figure><img src="../variants/${v.dog}" alt="dog ${v.id}"><figcaption>dog-house</figcaption></figure>
      </div>
    </section>`).join("\n");
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<title>Task 6 — Floresta Encantada variantes</title>
<style>
  body{font:14px/1.4 system-ui;background:#1a1a1a;color:#eee;margin:0;padding:16px}
  h1{font-size:18px} h2{font-size:14px;margin:24px 0 8px;color:#9f9}
  .pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  figure{margin:0;background:#111;padding:8px;border-radius:8px}
  img{width:100%;height:auto;image-rendering:auto;background:
    linear-gradient(45deg,#333 25%,transparent 25%),linear-gradient(-45deg,#333 25%,transparent 25%),
    linear-gradient(45deg,transparent 75%,#333 75%),linear-gradient(-45deg,transparent 75%,#333 75%);
    background-size:16px 16px;background-position:0 0,0 8px,8px -8px,-8px 0}
  figcaption{margin-top:6px;opacity:.7}
</style>
<h1>Floresta Encantada — 5 variantes (casa + casinha)</h1>
<p>PNG originais preservados. Checkerboard mostra transparência.</p>
${cards}
</html>`;
}

writeFileSync(join(sideDir, "index.html"), sideBySideHtml());

// Static side-by-side screenshots via Playwright file:// or serve
async function shootSideBySide() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
  const fileUrl = `file://${join(sideDir, "index.html").replace(/\\/g, "/")}`;
  await page.goto(fileUrl);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(sideDir, "all-variants-dpr2.png"), fullPage: true, animations: "disabled" });
  // zoomed crop of main row images via element screenshots
  for (const variant of VARIANTS) {
    const img = page.locator(`img[alt="main ${variant.id}"]`);
    await img.screenshot({ path: join(sideDir, `main-${variant.id}-dpr2.png`) });
    const dog = page.locator(`img[alt="dog ${variant.id}"]`);
    await dog.screenshot({ path: join(sideDir, `dog-${variant.id}-dpr2.png`) });
  }
  await browser.close();
}

const serve = spawn(process.execPath, [join(root, "scripts", "serve.mjs")], {
  cwd: root,
  stdio: ["ignore", "pipe", "pipe"],
});

const allBrowserMetrics = [];
try {
  await waitForServer("http://127.0.0.1:5173/");
  // Desktop Retina framing (DPR 2). Mobile profiles use max zoom (Aproximar).
  allBrowserMetrics.push(
    ...(await shootProfile(chromium, "chromium-desktop-retina", { width: 1280, height: 800 }, 2, false)),
  );
  allBrowserMetrics.push(
    ...(await shootProfile(chromium, "chromium-mobile-maxzoom", { width: 390, height: 844 }, 3, true)),
  );
  allBrowserMetrics.push(
    ...(await shootProfile(webkit, "webkit-mobile-maxzoom", { width: 390, height: 844 }, 3, true)),
  );
  await shootSideBySide();
  writeFileSync(join(metricsDir, "metrics-browser.json"), JSON.stringify(allBrowserMetrics, null, 2));
  console.log("shots + side-by-side written");
} finally {
  serve.kill("SIGTERM");
}
