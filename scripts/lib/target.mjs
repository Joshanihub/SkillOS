/**
 * scripts/lib/target.mjs
 *
 * Environment & Database Target Guard (Brief 11 / G3).
 * Ensures every database script explicitly declares its target environment,
 * verifies that the connection host matches expected host prefixes from docs/environments.json,
 * and requires dual-confirmation (--apply + CONFIRM_PROD=yes) for production writes.
 *
 * Zero secrets printed or stored.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..', '..');

const ENVIRONMENTS_FILE = path.join(rootDir, 'docs', 'environments.json');

/**
 * Loads docs/environments.json specification.
 */
export function loadEnvironmentsSpec() {
  if (!fs.existsSync(ENVIRONMENTS_FILE)) {
    throw new Error(`[target-guard] Environments spec missing at ${ENVIRONMENTS_FILE}`);
  }
  return JSON.parse(fs.readFileSync(ENVIRONMENTS_FILE, 'utf8'));
}

/**
 * Safely parses .env files into key-value map without overwriting existing process.env.
 */
export function readEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

/**
 * Masks a database connection URL for safe logging (no credentials).
 */
export function maskDatabaseUrl(rawUrl) {
  if (!rawUrl) return '(undefined)';
  try {
    const parsed = new URL(rawUrl);
    const maskedUser = parsed.username ? '***' : '';
    const maskedPass = parsed.password ? ':***' : '';
    const auth = (maskedUser || maskedPass) ? `${maskedUser}${maskedPass}@` : '';
    return `${parsed.protocol}//${auth}${parsed.host}${parsed.pathname}`;
  } catch {
    // If not a valid URL, mask any password-like patterns
    return rawUrl.replace(/:\/\/([^:@]+):([^@]+)@/, '://***:***@');
  }
}

/**
 * Extracts the hostname from a database connection string.
 */
export function extractHost(rawUrl) {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname;
  } catch {
    const match = rawUrl.match(/@([^:/]+)/);
    return match ? match[1] : null;
  }
}

/**
 * Resolves the database URL for a given target.
 */
export function resolveDatabaseUrl(target, { envOverride = null } = {}) {
  if (envOverride) return envOverride;

  if (target === 'prod') {
    if (process.env.PROD_DATABASE_URL) return process.env.PROD_DATABASE_URL;
    // Check if DATABASE_URL is already in process.env (e.g. from Vercel pull or export)
    if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
    // Check .env.production.local if present
    const prodEnv = readEnvFile(path.join(rootDir, 'platform', '.env.production.local'));
    if (prodEnv.DATABASE_URL) return prodEnv.DATABASE_URL;
    if (prodEnv.DIRECT_URL) return prodEnv.DIRECT_URL;
    // Check local platform/.env (detects if developer mistakenly targets prod while local env points to temp)
    const localEnv = readEnvFile(path.join(rootDir, 'platform', '.env'));
    if (localEnv.DATABASE_URL) return localEnv.DATABASE_URL;
    if (localEnv.DIRECT_URL) return localEnv.DIRECT_URL;
    return null;
  }

  if (target === 'temp') {
    if (process.env.TEMP_DATABASE_URL) return process.env.TEMP_DATABASE_URL;
    const tempEnv = readEnvFile(path.join(rootDir, 'platform', '.env'));
    if (tempEnv.DATABASE_URL) return tempEnv.DATABASE_URL;
    if (tempEnv.DIRECT_URL) return tempEnv.DIRECT_URL;
    if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
    return null;
  }

  if (target === 'local') {
    if (process.env.LOCAL_DATABASE_URL) return process.env.LOCAL_DATABASE_URL;
    const localEnv = readEnvFile(path.join(rootDir, 'platform', '.env.local'));
    if (localEnv.DATABASE_URL) return localEnv.DATABASE_URL;
    if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
    return 'postgresql://postgres:postgres@localhost:5432/skillos';
  }

  return null;
}

/**
 * Validates target against expected host prefixes and writes requirements.
 * Refuses execution if host does not match target.
 *
 * @param {string} target 'prod' | 'temp' | 'local'
 * @param {string} connectionUrl
 * @param {object} options { isWrite: boolean, isApply: boolean }
 * @returns {object} { target, host, maskedUrl, connectionUrl }
 */
export function validateDatabaseTarget(target, connectionUrl, { isWrite = false, isApply = false } = {}) {
  const spec = loadEnvironmentsSpec();
  const envConfig = spec.environments?.[target];

  if (!envConfig) {
    const valid = Object.keys(spec.environments || {}).join('|');
    throw new Error(`[target-guard] Invalid target: '${target}'. Must be one of: ${valid}`);
  }

  if (!connectionUrl) {
    throw new Error(`[target-guard] No database connection URL resolved for target '${target}'. Check your environment or pass connection string.`);
  }

  const host = extractHost(connectionUrl);
  if (!host) {
    throw new Error(`[target-guard] Could not parse host from database URL: ${maskDatabaseUrl(connectionUrl)}`);
  }

  // Verify host matches expected prefix
  const expectedPrefixes = envConfig.expectedHostPrefixes || [];
  const matchesPrefix = expectedPrefixes.some((prefix) => host.includes(prefix));

  if (!matchesPrefix) {
    throw new Error(
      `[target-guard] REFUSAL: Target is '${target}', but connection host is '${host}'.\n` +
      `Expected host to match one of: [${expectedPrefixes.join(', ')}].\n` +
      `Aborting database operation to prevent cross-environment contamination.`
    );
  }

  // Guard production writes
  if (target === 'prod' && isWrite) {
    if (!isApply) {
      throw new Error(
        `[target-guard] REFUSAL: Production write operation requires --apply flag. (Running in dry-run mode)`
      );
    }
    if (process.env.CONFIRM_PROD !== 'yes') {
      throw new Error(
        `[target-guard] REFUSAL: Production write requires CONFIRM_PROD=yes environment variable.\n` +
        `Example: CONFIRM_PROD=yes node <script> --target=prod --apply`
      );
    }
  }

  return {
    target,
    host,
    maskedUrl: maskDatabaseUrl(connectionUrl),
    connectionUrl,
  };
}

/**
 * Top-level guard for database CLI scripts.
 * Parses CLI arguments, validates the environment, prints banner, and returns connection info.
 *
 * Usage:
 *   const { target, dbUrl, isApply, isDryRun } = guardDatabaseScript({ isWrite: true });
 */
export function guardDatabaseScript({
  isWrite = false,
  args = process.argv.slice(2),
  customUrl = null,
} = {}) {
  let target = null;
  let isApply = false;

  for (const arg of args) {
    if (arg.startsWith('--target=')) {
      target = arg.slice('--target='.length).trim();
    } else if (arg === '--apply') {
      isApply = true;
    }
  }

  if (!target) {
    console.error(`[target-guard] ERROR: Missing required flag --target=prod|temp|local`);
    console.error(`  Example: node <script> --target=temp`);
    process.exit(1);
  }

  let dbUrl = customUrl || resolveDatabaseUrl(target);
  if (!dbUrl) {
    console.error(`[target-guard] ERROR: Unable to resolve database URL for target '${target}'.`);
    if (target === 'prod') {
      console.error(`  Make sure PROD_DATABASE_URL or DATABASE_URL is set in environment.`);
    }
    process.exit(1);
  }

  try {
    const validated = validateDatabaseTarget(target, dbUrl, { isWrite, isApply });
    const isDryRun = isWrite && !isApply;

    // Masked banner
    console.log(
      `[target-guard] TARGET ${validated.target} · host ${validated.host} · mode ${isDryRun ? 'DRY-RUN' : isWrite ? 'LIVE-APPLY' : 'READ-ONLY'}`
    );

    return {
      target: validated.target,
      host: validated.host,
      maskedUrl: validated.maskedUrl,
      dbUrl: validated.connectionUrl,
      isApply,
      isDryRun,
    };
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
