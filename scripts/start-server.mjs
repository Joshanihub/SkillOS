import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const platformDir = path.resolve(__dirname, '..', 'platform');

const env = {
  ...process.env,
  DATABASE_URL: 'postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev',
  DIRECT_URL: 'postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev',
  PORT: '3000',
};

const child = spawn('npx next start -p 3000', {
  cwd: platformDir,
  shell: true,
  stdio: 'inherit',
  env,
});

child.on('close', (code) => {
  process.exit(code ?? 0);
});

