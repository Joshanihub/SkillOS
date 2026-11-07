#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: node scripts/evidence-run.mjs <label> -- <command...>');
  process.exit(1);
}

const label = args[0];
const dashDashIdx = args.indexOf('--');
let cmdParts;
if (dashDashIdx !== -1) {
  cmdParts = args.slice(dashDashIdx + 1);
} else {
  cmdParts = args.slice(1);
}

if (cmdParts.length === 0) {
  console.error(`Error: No command specified for label '${label}'`);
  process.exit(1);
}

const commandStr = cmdParts.join(' ');

let headCommit = 'unknown';
try {
  headCommit = execSync('git rev-parse HEAD', { cwd: rootDir, encoding: 'utf8' }).trim();
} catch (e) {
  headCommit = 'unknown';
}

const utcStart = new Date().toISOString();
const nodeVersion = process.version;

const rawDir = path.join(rootDir, 'evidence', 'raw');
fs.mkdirSync(rawDir, { recursive: true });
const rawFile = path.join(rawDir, `${label}.txt`);
const relPath = `evidence/raw/${label}.txt`;

console.log(`[evidence-run] Running '${label}': ${commandStr}`);

// Determine working directory: if running tsc or platform-specific tools from root, resolve to platform/
let execCwd = rootDir;
if (commandStr.trim() === 'npx tsc --noEmit' || commandStr.startsWith('npx tsc')) {
  execCwd = path.join(rootDir, 'platform');
}

const child = spawn(commandStr, {
  cwd: execCwd,
  shell: true,
  stdio: ['inherit', 'pipe', 'pipe'],
  env: process.env,
});

let outputBuffer = '';

child.stdout.on('data', (data) => {
  outputBuffer += data.toString();
  process.stdout.write(data);
});

child.stderr.on('data', (data) => {
  outputBuffer += data.toString();
  process.stderr.write(data);
});

child.on('close', (code) => {
  const exitCode = code ?? 0;
  
  const header = [
    '=== EVIDENCE ARTIFACT ===',
    `Label: ${label}`,
    `Command: ${commandStr}`,
    `Timestamp: ${utcStart}`,
    `Commit: ${headCommit}`,
    `Node: ${nodeVersion}`,
    `Exit Code: ${exitCode}`,
    '=========================',
    '',
    ''
  ].join('\n');

  const fullContent = header + outputBuffer;
  fs.writeFileSync(rawFile, fullContent, 'utf8');

  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(rawFile)).digest('hex');

  // Update evidence/MANIFEST.json
  const manifestPath = path.join(rootDir, 'evidence', 'MANIFEST.json');
  let manifest = [];
  if (fs.existsSync(manifestPath)) {
    try {
      const raw = fs.readFileSync(manifestPath, 'utf8');
      manifest = JSON.parse(raw);
      if (!Array.isArray(manifest)) {
        manifest = [];
      }
    } catch {
      manifest = [];
    }
  }

  const newEntry = {
    label,
    path: relPath,
    sha256,
    exitCode,
    utc: utcStart,
    head: headCommit,
  };

  const existingIdx = manifest.findIndex((m) => m.label === label);
  if (existingIdx !== -1) {
    manifest[existingIdx] = newEntry;
  } else {
    manifest.push(newEntry);
  }

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log(`\n[evidence-run] Saved artifact: ${relPath}`);
  console.log(`[evidence-run] SHA-256: ${sha256}`);
  console.log(`[evidence-run] Exit Code: ${exitCode}`);

  process.exit(exitCode);
});
