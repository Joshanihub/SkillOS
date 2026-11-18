#!/usr/bin/env node
/**
 * scripts/funnel-report.mjs
 *
 * Operator-only CLI: reads the production database and prints a campaign
 * attribution funnel report.
 *
 * Usage:
 *   node scripts/funnel-report.mjs [--target=temp|prod]
 *
 * Requires DATABASE_URL to be set (read from platform/.env by default or
 * set TARGET=prod to load from Vercel env, which must be pulled first).
 *
 * No secrets in source; connection string read from env only.
 */

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// ---------------------------------------------------------------------------
// Argument parsing
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const targetArg = args.find((a) => a.startsWith("--target="))?.split("=")[1] ?? "temp";
const isProd = targetArg === "prod";

// ---------------------------------------------------------------------------
// Load env
// ---------------------------------------------------------------------------
function loadEnv(file) {
  try {
    const raw = readFileSync(file, "utf8");
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx < 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  } catch {
    // env file absent — rely on existing process.env
  }
}

if (!isProd) {
  loadEnv(path.join(__dirname, "../platform/.env"));
  loadEnv(path.join(__dirname, "../platform/.env.local"));
} else {
  // For production, DATABASE_URL must be pre-set in environment
  // (e.g. via `vercel env pull` or explicit export)
  if (!process.env.DATABASE_URL) {
    console.error(
      "[funnel-report] ERROR: --target=prod requires DATABASE_URL to be set.\n" +
        "  Run: vercel env pull platform/.env.production.local && node scripts/funnel-report.mjs --target=prod"
    );
    process.exit(1);
  }
}

const dbUrl = process.env.DATABASE_URL || process.env.DIRECT_URL;
if (!dbUrl) {
  console.error("[funnel-report] ERROR: DATABASE_URL not found in environment.");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Mask connection string for display
// ---------------------------------------------------------------------------
function maskUrl(url) {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.username}:***@${u.host}${u.pathname.split("?")[0]}`;
  } catch {
    return "***";
  }
}

console.log(`\n[funnel-report] target=${targetArg} db=${maskUrl(dbUrl)}\n`);

// ---------------------------------------------------------------------------
// pg query helper
// ---------------------------------------------------------------------------
// Use pg from platform/node_modules
const pgPath = path.join(__dirname, "../platform/node_modules/pg");
const { Client } = require(pgPath);

const client = new Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });

async function query(sql, params = []) {
  const res = await client.query(sql, params);
  return res.rows;
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
async function main() {
  await client.connect();

  // 1. Overall funnel totals
  const [userCount] = await query(`SELECT COUNT(*) AS count FROM "User"`);
  const [keyCount] = await query(`SELECT COUNT(*) AS count FROM "ApiKey" WHERE "revokedAt" IS NULL`);
  const [attrCount] = await query(
    `SELECT COUNT(*) AS count FROM "UserAttribution"`.replace(
      '"UserAttribution"',
      `"UserAttribution"` // will fail gracefully if table doesn't exist
    )
  ).catch(() => [{ count: "N/A (table missing — apply migration first)" }]);

  console.log("=== FUNNEL OVERVIEW ===");
  console.log(`  Total users:                  ${userCount.count}`);
  console.log(`  Active API keys:              ${keyCount.count}`);
  console.log(`  Attribution records (opted-in): ${attrCount.count}`);
  console.log("");

  // 2. Attribution breakdown by campaign (if table exists)
  if (typeof attrCount.count === "string" && attrCount.count.startsWith("N/A")) {
    console.log("=== CAMPAIGN BREAKDOWN ===");
    console.log("  Skipped: UserAttribution table not yet created.");
    console.log("  → Ask Joshua to run: npx prisma migrate deploy (from platform/)");
  } else {
    const campaigns = await query(`
      SELECT
        COALESCE(a."utmCampaign", '(none)') AS campaign,
        COALESCE(a."utmSource", '(none)')   AS source,
        COUNT(DISTINCT a."userId")           AS signups,
        COUNT(DISTINCT k."id")               AS api_keys
      FROM "UserAttribution" a
      LEFT JOIN "ApiKey" k ON k."userId" = a."userId" AND k."revokedAt" IS NULL
      GROUP BY a."utmCampaign", a."utmSource"
      ORDER BY signups DESC
      LIMIT 20
    `);

    console.log("=== CAMPAIGN BREAKDOWN (Top 20, attribution-consented users only) ===");
    if (campaigns.length === 0) {
      console.log("  No attribution records yet.");
    } else {
      const header = ["Campaign", "Source", "Signups", "API Keys", "Key/Signup%"].map((h) =>
        h.padEnd(20)
      );
      console.log("  " + header.join("  "));
      console.log("  " + "-".repeat(100));
      for (const row of campaigns) {
        const pct =
          Number(row.signups) > 0
            ? ((Number(row.api_keys) / Number(row.signups)) * 100).toFixed(1) + "%"
            : "—";
        console.log(
          "  " +
            [row.campaign, row.source, row.signups, row.api_keys, pct]
              .map((v) => String(v).padEnd(20))
              .join("  ")
        );
      }
    }
    console.log("");

    // 3. MCP activation (SkillActivation, source="mcp")
    const [mcpActivations] = await query(
      `SELECT COUNT(DISTINCT "userId") AS count FROM "SkillActivation" WHERE source = 'mcp'`
    ).catch(() => [{ count: "N/A (table missing)" }]);
    console.log("=== MCP ACTIVATIONS ===");
    console.log(`  Users with at least one MCP skill activation: ${mcpActivations.count}`);
  }

  console.log("");
  console.log(
    "NOTE: Visit counts are not stored server-side. For pageview data, check PostHog EU dashboard."
  );
  console.log("NOTE: Only users who granted analytics consent appear in campaign breakdown.\n");

  await client.end();
}

main().catch((err) => {
  console.error("[funnel-report] FATAL:", err.message);
  client.end().catch(() => {});
  process.exit(1);
});
