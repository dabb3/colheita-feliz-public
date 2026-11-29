/**
 * Task 6 — measured metrics for Floresta house variants.
 * File bytes: measured on disk.
 * Decoded RGBA bytes: measured as width*height*4 after sharp decode (GPU/browser may differ).
 * Decode time: measured sharp decode wall time (Node); browser times come from Playwright separately.
 */
import sharp from "sharp";
import { readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const varDir = join(root, "test-results/decoration-task6/variants");
const outDir = join(root, "test-results/decoration-task6/metrics");
mkdirSync(outDir, { recursive: true });

const files = readdirSync(varDir).filter((f) => /\.(png|webp)$/i.test(f));
const rows = [];

for (const file of files) {
  const path = join(varDir, file);
  const fileBytes = statSync(path).size;
  const samples = [];
  let width = 0;
  let height = 0;
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    const img = sharp(path);
    const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const t1 = performance.now();
    width = info.width;
    height = info.height;
    samples.push({ ms: t1 - t0, decodedBytes: data.length });
  }
  samples.sort((a, b) => a.ms - b.ms);
  const mid = samples[Math.floor(samples.length / 2)];
  rows.push({
    file,
    fileBytes,
    fileKiB: +(fileBytes / 1024).toFixed(1),
    width,
    height,
    decodedRgbaBytes: width * height * 4,
    decodedRgbaMiB: +((width * height * 4) / (1024 * 1024)).toFixed(3),
    decodeMsMedian_nodeSharp: +mid.ms.toFixed(2),
    decodeMsMin_nodeSharp: +samples[0].ms.toFixed(2),
    decodeMsMax_nodeSharp: +samples[samples.length - 1].ms.toFixed(2),
    kind: "measured",
    notes: "decodedRgbaBytes = width*height*4 after CPU decode; browser GPU memory may differ",
  });
}

rows.sort((a, b) => a.file.localeCompare(b.file));
writeFileSync(join(outDir, "metrics-node.json"), JSON.stringify(rows, null, 2));

const byAsset = { "main-house": [], "dog-house": [] };
for (const row of rows) {
  const asset = row.file.startsWith("main-house") ? "main-house" : "dog-house";
  const id = row.file.replace(/^main-house\.|^dog-house\./, "").replace(/\.(png|webp)$/, "");
  byAsset[asset].push({ id, ...row });
}

writeFileSync(join(outDir, "metrics-by-asset.json"), JSON.stringify(byAsset, null, 2));
console.log(JSON.stringify(byAsset, null, 2));
