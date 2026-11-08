/**
 * compress-icon.mjs
 * X5: Resize and compress /icon.jpg to displayed size (max 64px for Nav 30px + Footer 32px + 2x displays).
 * Uses sharp. Output: platform/public/icon.jpg (replaced in-place) + backup at evidence/raw/icon-original.jpg
 * Also produces a WebP at platform/public/icon.webp for future use.
 *
 * Usage: node scripts/compress-icon.mjs [--dry-run]
 */

// Run via: node --loader ./platform/node_modules/sharp/lib ... or use createRequire
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const sharp = require("../platform/node_modules/sharp");
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { copyFileSync, statSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const src = resolve(root, "platform/public/icon.jpg");
const backup = resolve(root, "evidence/raw/icon-original.jpg");
const destJpg = resolve(root, "platform/public/icon.jpg");
const destWebp = resolve(root, "platform/public/icon.webp");

const DRY_RUN = process.argv.includes("--dry-run");

// Largest displayed usage: Nav 30px, Footer 32px → 32px @ 2x = 64px
const TARGET_SIZE = 64;

async function run() {
  const origStat = statSync(src);
  console.log(`Original: ${src}`);
  console.log(`  Size: ${origStat.size} bytes (${Math.round(origStat.size / 1024)} KiB)`);

  // Read file into buffer first so Windows doesn't lock the file handle
  const inputBuffer = readFileSync(src);

  // Get original metadata
  const meta = await sharp(inputBuffer).metadata();
  console.log(`  Dimensions: ${meta.width}x${meta.height}`);

  if (DRY_RUN) {
    console.log("\n[DRY RUN] Would resize to", TARGET_SIZE, "x", TARGET_SIZE, "and re-encode as JPEG q=85 and WebP q=80");
    console.log("[DRY RUN] Backup path:", backup);
    return;
  }

  // Backup original
  mkdirSync(dirname(backup), { recursive: true });
  if (!existsSync(backup)) {
    copyFileSync(src, backup);
    console.log(`\nBackup saved: ${backup}`);
  } else {
    console.log(`\nBackup already exists: ${backup}`);
  }

  // Compress JPEG in-place using inputBuffer
  const jpgBuf = await sharp(inputBuffer)
    .resize(TARGET_SIZE, TARGET_SIZE, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .jpeg({ quality: 85, progressive: true, mozjpeg: true })
    .toBuffer();

  writeFileSync(destJpg, jpgBuf);
  console.log(`\nCompressed JPEG: ${destJpg}`);
  console.log(`  New size: ${jpgBuf.length} bytes (${Math.round(jpgBuf.length / 1024)} KiB)`);
  console.log(`  Reduction: ${Math.round((1 - jpgBuf.length / origStat.size) * 100)}%`);

  // Also produce WebP
  const webpBuf = await sharp(inputBuffer)
    .resize(TARGET_SIZE, TARGET_SIZE, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .webp({ quality: 80 })
    .toBuffer();

  writeFileSync(destWebp, webpBuf);
  console.log(`\nWebP: ${destWebp}`);
  console.log(`  Size: ${webpBuf.length} bytes (${Math.round(webpBuf.length / 1024)} KiB)`);

  // Report
  console.log("\n--- SUMMARY ---");
  console.log(`Original:  ${origStat.size} bytes  (${Math.round(origStat.size / 1024)} KiB)`);
  console.log(`JPEG out:  ${jpgBuf.length} bytes  (${Math.round(jpgBuf.length / 1024)} KiB)  (-${Math.round((1 - jpgBuf.length / origStat.size) * 100)}%)`);
  console.log(`WebP out:  ${webpBuf.length} bytes  (${Math.round(webpBuf.length / 1024)} KiB)  (-${Math.round((1 - webpBuf.length / origStat.size) * 100)}%)`);
}

run().catch(e => { console.error(e); process.exit(1); });

