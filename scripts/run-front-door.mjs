import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const platformDir = path.join(rootDir, 'platform');

const env = {
  ...process.env,
  DATABASE_URL: 'postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev',
  DIRECT_URL: 'postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev',
};

const child = spawn('node --import tsx --import ./scripts/register-server-only-test.cjs scripts/test-front-door-path.ts', {
  cwd: platformDir,
  shell: true,
  stdio: 'inherit',
  env,
});

child.on('close', (code) => {
  process.exit(code ?? 0);
});
