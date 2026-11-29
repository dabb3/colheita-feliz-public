/**
 * Task 6 pilot — generate Floresta Encantada house variants (scratch only).
 * Does not touch production catalogs or original decoration PNGs.
 *
 * WebP uses libwebp cwebp -lossless -exact so transparent RGB matches PNG.
 */
import sharp from "sharp";
import { spawnSync } from "node:child_process";
import { mkdirSync, copyFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(root, "..");
const cwebp = join(repo, ".tools/libwebp/bin/cwebp.exe");
const srcDir = join(root, "public/assets/classic/decorations/floresta_encantada");
const outDir = join(root, "test-results/decoration-task6/variants");
mkdirSync(outDir, { recursive: true });

if (!existsSync(cwebp)) throw new Error(`missing ${cwebp}`);

const houses = [
  { key: "main-house", classic: { w: 600, h: 400 } },
  { key: "dog-house", classic: { w: 320, h: 213 } },
];

function encodeExactWebp(pngPath, webpPath) {
  const r = spawnSync(cwebp, ["-lossless", "-exact", "-q", "100", pngPath, "-o", webpPath], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`cwebp failed: ${r.stderr || r.stdout}`);
}

async function rgba(path) {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
}

function pixelReport(a, b) {
  if (a.width !== b.width || a.height !== b.height) {
    return { equal: false, reason: `dims ${a.width}x${a.height} vs ${b.width}x${b.height}`, measured: true };
  }
  let byteDiffs = 0;
  let opaqueDiff = 0;
  let transparentDiff = 0;
  let maxOpaqueDelta = 0;
  let opaque = 0;
  let transparent = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.max(
      Math.abs(a.data[i] - b.data[i]),
      Math.abs(a.data[i + 1] - b.data[i + 1]),
      Math.abs(a.data[i + 2] - b.data[i + 2]),
      Math.abs(a.data[i + 3] - b.data[i + 3]),
    );
    if (a.data[i + 3] === 0) {
      transparent++;
      if (d) transparentDiff++;
    } else {
      opaque++;
      if (d) {
        opaqueDiff++;
        if (d > maxOpaqueDelta) maxOpaqueDelta = d;
      }
    }
    if (d) byteDiffs += [0, 1, 2, 3].filter((c) => a.data[i + c] !== b.data[i + c]).length;
  }
  return {
    equal: byteDiffs === 0,
    byteDiffs,
    opaque,
    transparent,
    opaqueDiff,
    transparentDiff,
    maxOpaqueDelta,
    pixels: a.width * a.height,
    measured: true,
  };
}

const report = { generated: [], pixelChecks: [], encoder: "cwebp -lossless -exact" };

for (const house of houses) {
  const src = join(srcDir, `${house.key}.png`);
  const originalOut = join(outDir, `${house.key}.original-png-1536.png`);
  copyFileSync(src, originalOut);

  const meta = await sharp(src).metadata();
  if (meta.width !== 1536 || meta.height !== 1024) {
    throw new Error(`${house.key} expected 1536x1024, got ${meta.width}x${meta.height}`);
  }

  const webpOrig = join(outDir, `${house.key}.webp-lossless-1536.webp`);
  encodeExactWebp(originalOut, webpOrig);

  // Intermediate PNGs for resized WebP (exact encode from resized PNG)
  const png1200 = join(outDir, `${house.key}.tmp-1200.png`);
  const png900 = join(outDir, `${house.key}.tmp-900.png`);
  await sharp(src).resize(1200, 800, { fit: "fill", kernel: sharp.kernel.lanczos3 }).png().toFile(png1200);
  await sharp(src).resize(900, 600, { fit: "fill", kernel: sharp.kernel.lanczos3 }).png().toFile(png900);

  const webp1200 = join(outDir, `${house.key}.webp-lossless-1200.webp`);
  const webp900 = join(outDir, `${house.key}.webp-lossless-900.webp`);
  encodeExactWebp(png1200, webp1200);
  encodeExactWebp(png900, webp900);
  unlinkSync(png1200);
  unlinkSync(png900);

  const pngClassic = join(outDir, `${house.key}.png-classic-${house.classic.w}x${house.classic.h}.png`);
  await sharp(src)
    .resize(house.classic.w, house.classic.h, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .png({ compressionLevel: 9 })
    .toFile(pngClassic);

  const check = pixelReport(await rgba(originalOut), await rgba(webpOrig));
  report.pixelChecks.push({
    asset: house.key,
    compare: "original-png-1536 vs webp-lossless-1536 (cwebp -exact)",
    ...check,
  });
  console.log(`${house.key} RGBA:`, check.equal ? "EXACT" : check);

  report.generated.push({
    asset: house.key,
    variants: [
      "original-png-1536",
      "webp-lossless-1536",
      "webp-lossless-1200",
      "webp-lossless-900",
      "png-classic",
    ],
  });
}

writeFileSync(join(outDir, "generate-report.json"), JSON.stringify(report, null, 2));
console.log("variants written to", outDir);
if (report.pixelChecks.some((c) => !c.equal)) process.exit(1);
