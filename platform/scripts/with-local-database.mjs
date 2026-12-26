#!/usr/bin/env node
/**
 * Cross-platform equivalent of scripts/with-local-database.ps1.
 * Runs one repository-owned command with DATABASE_URL and DIRECT_URL pinned
 * to a loopback Postgres instance (preserving CI's loopback URL if already set).
 */

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const platformDir = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);

const DEFAULT_LOCAL_URL = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost"]);

function assertLoopback(urlStr, label) {
  let host;
  try {
    host = new URL(urlStr).hostname;
  } catch {
    throw new Error(`Refusing to run: ${label} is not a valid URL.`);
  }
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new Error(`Refusing to run: ${label} must target loopback (got '${host}').`);
  }
}

const task = process.argv[2];
const VALID_TASKS = new Set([
  "dev",
  "build",
  "migrate",
  "seed",
  "sync-registry",
  "test-all",
  "test-mcp",
  "test-changelog",
  "test-entitlements-quota",
  "test-governance-expansion",
  "test-registry-artifacts",
  "test-workflows",
  "test-health",
  "test-anomaly-sentry",
  "test-contribution-publication",
  "verify",
]);

if (!task || !VALID_TASKS.has(task)) {
  console.error(`Usage: node scripts/with-local-database.mjs <${[...VALID_TASKS].join("|")}>`);
  process.exit(1);
}

const envDbUrl = process.env.DATABASE_URL;
const dbUrl = envDbUrl && LOOPBACK_HOSTS.has((() => { try { return new URL(envDbUrl).hostname; } catch { return ""; } })())
  ? envDbUrl
  : DEFAULT_LOCAL_URL;
const directUrl = process.env.DIRECT_URL && LOOPBACK_HOSTS.has((() => { try { return new URL(process.env.DIRECT_URL).hostname; } catch { return ""; } })())
  ? process.env.DIRECT_URL
  : dbUrl;

assertLoopback(dbUrl, "DATABASE_URL");
assertLoopback(directUrl, "DIRECT_URL");

const childEnv = {
  ...process.env,
  DATABASE_URL: dbUrl,
  DIRECT_URL: directUrl,
};

function run(cmd, args, extraEnv = {}) {
  const res = spawnSync(cmd, args, {
    cwd: platformDir,
    env: { ...childEnv, ...extraEnv },
    stdio: "inherit",
    shell: process.platform === "win32" && (cmd === "npx" || cmd === "npm"),
  });
  if (res.error) {
    console.error(res.error);
    process.exit(1);
  }
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function collectTests(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTests(full));
    } else if (entry.isFile() && entry.name.endsWith(".test.ts") && !full.endsWith(path.join("__tests__", "sdk.test.ts"))) {
      results.push(full);
    }
  }
  return results;
}

function formatSafeDbTarget(urlStr) {
  const parsed = new URL(urlStr);
  const dbName = parsed.pathname.replace(/^\//, "") || "postgres";
  return `${parsed.hostname}:${parsed.port || "5432"}/${dbName}`;
}

async function assertLocalPostgresReady(urlStr) {
  const { Client } = require("pg");
  const target = formatSafeDbTarget(urlStr);
  const client = new Client({ connectionString: urlStr, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    await client.query("SELECT 1");
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`\n[with-local-database] test:mcp needs Postgres at ${target} (${reason}).`);
    console.error("Start the local database and apply migrations/registry sync first:");
    console.error("  1. docker compose -f docker-compose.yml up -d postgres");
    console.error("  2. npm --prefix platform run db:local:migrate");
    console.error("  3. npm --prefix platform run sync:registry\n");
    process.exit(1);
  } finally {
    await client.end().catch(() => {});
  }
}

switch (task) {
  case "dev":
    run("npx", ["next", "dev"]);
    break;
  case "build":
    run("npx", ["prisma", "generate"]);
    run("npx", ["next", "build"]);
    break;
  case "migrate":
    run("npx", ["prisma", "migrate", "deploy"]);
    break;
  case "seed":
    run("npx", ["prisma", "db", "seed"]);
    break;
  case "sync-registry":
    run("npx", ["tsx", "scripts/sync-registry.ts"]);
    break;
  case "test-all": {
    const testFiles = collectTests(path.join(platformDir, "src"));
    run(process.execPath, ["--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "--test-concurrency=1", "--test", ...testFiles]);
    run(process.execPath, ["--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "src/__tests__/sdk.test.ts"]);
    break;
  }
  case "test-mcp":
    await assertLocalPostgresReady(dbUrl);
    run(process.execPath, [
      "--import", "tsx",
      "--import", "./scripts/register-server-only-test.cjs",
      "src/__tests__/sdk.test.ts",
    ]);
    run(process.execPath, [
      "--import", "tsx",
      "--import", "./scripts/register-server-only-test.cjs",
      "--test-concurrency=1",
      "--test",
      "src/lib/skill-activation-eligibility.test.ts",
      "src/app/api/mcp/activation-gate.integration.test.ts",
      "src/app/api/mcp/route.streamable.test.ts",
    ]);
    if (process.platform === "win32" && !process.env.CI) {
      run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/test-mcp-activation-gate-db.ps1"]);
    } else {
      const { Client } = require("pg");
      const gateDbName = `skillos_mcp_gate_${crypto.randomBytes(8).toString("hex")}`;
      const adminUrl = new URL(dbUrl);
      adminUrl.pathname = "/postgres";
      const gateUrl = new URL(dbUrl);
      gateUrl.pathname = `/${gateDbName}`;
      assertLoopback(gateUrl.toString(), "MCP_GATE_DATABASE_URL");

      const runAsync = async () => {
        const client = new Client({ connectionString: adminUrl.toString() });
        await client.connect();
        try {
          await client.query(`CREATE DATABASE "${gateDbName}"`);
        } finally {
          await client.end();
        }
        try {
          const migrateRes = spawnSync("npx", ["prisma", "migrate", "deploy"], {
            cwd: platformDir,
            env: { ...childEnv, DATABASE_URL: gateUrl.toString(), DIRECT_URL: gateUrl.toString() },
            stdio: "inherit",
            shell: process.platform === "win32",
          });
          if (migrateRes.status !== 0) {
            process.exitCode = migrateRes.status ?? 1;
            return;
          }

          const testRes = spawnSync(
            process.execPath,
            ["--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "--test", "src/app/api/mcp/activation-gate.database.integration.test.ts"],
            {
              cwd: platformDir,
              env: {
                ...childEnv,
                DATABASE_URL: gateUrl.toString(),
                DIRECT_URL: gateUrl.toString(),
                SKILLOS_ACTIVATION_GATE_DATABASE_TEST: "1",
              },
              stdio: "inherit",
            },
          );
          if (testRes.status !== 0) {
            process.exitCode = testRes.status ?? 1;
            return;
          }
        } finally {
          const dropClient = new Client({ connectionString: adminUrl.toString() });
          await dropClient.connect();
          try {
            await dropClient.query(`DROP DATABASE IF EXISTS "${gateDbName}" WITH (FORCE)`);
          } finally {
            await dropClient.end();
          }
        }
      };
      runAsync().catch((err) => {
        console.error(err);
        process.exit(1);
      });
    }
    break;
  case "test-changelog":
    run(process.execPath, [
      "--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "--test",
      "src/app/api/changelog/feed.xml/route.test.ts",
      "src/app/api/changelog/route.test.ts",
      "src/app/changelog/ChangelogClient.test.tsx",
      "src/lib/changelog-links.test.ts",
      "src/lib/changelog-auto.test.ts",
    ]);
    break;
  case "test-entitlements-quota":
    run(process.execPath, ["--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "--test", "src/lib/entitlements-quota.test.ts"]);
    break;
  case "test-governance-expansion":
    run(process.execPath, ["--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "--test", "src/lib/governance-expansion.test.ts"]);
    break;
  case "test-registry-artifacts":
    run(process.execPath, ["scripts/registry-integrity.mjs", "--check"]);
    run(process.execPath, ["--test", "scripts/registry-mirror.test.mjs"]);
    run(process.execPath, ["scripts/registry-mirror.mjs", "--check"]);
    run(process.execPath, ["--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "--test", "src/lib/skill-reader.test.ts"]);
    break;
  case "test-workflows":
    run(process.execPath, [
      "--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "--test",
      "src/lib/workflow-graph.test.ts",
      "src/lib/workflow-executor.test.ts",
      "src/lib/workflow-designer.test.ts",
      "src/lib/workflow-execution.test.ts",
      "src/lib/workflow-run-quota.test.ts",
      "src/lib/workflow-queue.test.ts",
      "src/lib/workflow-mcp-auth.test.ts",
      "src/lib/workflow-mcp-client.test.ts",
      "src/lib/sdk-workflow-run.test.ts",
    ]);
    break;
  case "test-health":
    run(process.execPath, [
      "--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "--test",
      "src/app/api/health/route.test.ts",
      "src/lib/health-polling.test.ts",
      "src/lib/mcp-system-health.test.ts",
      "src/lib/mcp-health-probe.test.ts",
    ]);
    break;
  case "test-anomaly-sentry":
    run(
      process.execPath,
      ["--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "--test", "src/lib/agent-passport/anomaly-sentry.test.ts", "src/lib/agent-passport/anomaly-sentry.integration.test.ts"],
      { SKILLOS_ANOMALY_SENTRY_E2E: "1", SKILLOS_ANOMALY_SENTRY_E2E_TARGET: "disposable-local" },
    );
    break;
  case "test-contribution-publication":
    run(process.execPath, ["--import", "tsx", "--import", "./scripts/register-server-only-test.cjs", "--test", "src/lib/contribution-publication.test.ts"]);
    run(process.execPath, ["--import", "tsx", "--test", "src/lib/resend/contribution-review-templates.test.ts"]);
    break;
  case "verify":
    console.log("Both Prisma URLs target loopback.");
    break;
}
