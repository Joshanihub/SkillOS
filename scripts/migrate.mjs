#!/usr/bin/env node
/**
 * scripts/migrate.mjs
 *
 * Environment-guarded wrapper for Prisma migrations (Brief 11 / G3).
 * Refuses execution if connection host doesn't match --target.
 * Production migrations require --apply AND CONFIRM_PROD=yes.
 *
 * Usage:
 *   node scripts/migrate.mjs --target=temp --action=status
 *   node scripts/migrate.mjs --target=temp --action=deploy --apply
 *   CONFIRM_PROD=yes node scripts/migrate.mjs --target=prod --action=deploy --apply
 */

import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardDatabaseScript } from './lib/target.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const platformDir = path.join(rootDir, 'platform');
const schemaPath = path.join(platformDir, 'prisma', 'schema.prisma');

const args = process.argv.slice(2);
let action = 'status';
for (const arg of args) {
  if (arg.startsWith('--action=')) {
    action = arg.slice('--action='.length).trim();
  }
}

const isWrite = action === 'deploy';
const { target, dbUrl, isApply, isDryRun } = guardDatabaseScript({
  isWrite,
  args,
});

if (isWrite && isDryRun) {
  console.log(`[migrate] Action 'deploy' requested in dry-run mode. Add --apply to execute migration deploy.`);
  process.exit(0);
}

const prismaCmd = action === 'deploy' ? 'migrate deploy' : 'migrate status';
console.log(`[migrate] Running prisma ${prismaCmd} on target '${target}'...\n`);

const prismaBin = path.join(platformDir, 'node_modules', '.bin', process.platform === 'win32' ? 'prisma.cmd' : 'prisma');

const env = {
  ...process.env,
  DATABASE_URL: dbUrl,
  DIRECT_URL: dbUrl,
};

try {
  execSync(`"${prismaBin}" ${prismaCmd} --schema="${schemaPath}"`, {
    cwd: platformDir,
    env,
    stdio: 'inherit',
  });
} catch (err) {
  console.error(`[migrate] Command failed with exit code: ${err.status}`);
  process.exit(err.status || 1);
}
