import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const screenshotDir = path.join(rootDir, 'evidence', 'raw', 'screenshots');
fs.mkdirSync(screenshotDir, { recursive: true });

const name = process.argv[2] || 'screenshot';
const url = process.argv[3] || 'http://localhost:3000/';
const outputPath = path.join(screenshotDir, `${name}.png`);

console.log(`Taking screenshot at 412x823: ${url} -> ${path.relative(rootDir, outputPath)}`);

try {
  execSync(
    `"${chromePath}" --headless --no-sandbox --disable-gpu --window-size=412,823 --hide-scrollbars --screenshot="${outputPath}" "${url}"`,
    { stdio: 'inherit', timeout: 30000 }
  );
  console.log(`Screenshot saved: ${path.relative(rootDir, outputPath)}`);
} catch (err) {
  console.error(`Failed to capture screenshot:`, err.message);
  process.exit(1);
}

