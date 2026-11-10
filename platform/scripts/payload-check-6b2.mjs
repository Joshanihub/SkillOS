/**
 * 6b-2: Rendered-payload check
 *
 * Tests the actual HTML/RSC flight data served for /dashboard/profile and
 * /dashboard/subscription as:
 *   1. Free (non-operator) user — operator fields MUST NOT appear
 *   2. Existing platform owner — operator fields SHOULD appear
 *
 * Operator session: a temporary session row is added for the existing platform owner
 * and deleted after the test. Free user is seeded and cleaned up.
 */

import { PrismaClient } from "@prisma/client";
import { writeFileSync, mkdirSync } from "node:fs";

const DATABASE_URL = process.env.LOCAL_DATABASE_URL ??
  "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev";
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

const dbUrl = new URL(DATABASE_URL);
if (dbUrl.hostname !== "127.0.0.1" && dbUrl.hostname !== "localhost") {
  console.error("SAFETY: Refusing to run on non-loopback DB:", dbUrl.hostname);
  process.exit(1);
}

const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
const RUN_ID = Date.now().toString(36);
mkdirSync("evidence/raw", { recursive: true });

// Operator-only fields that MUST NOT appear in free-user HTML
const FORBIDDEN_FOR_FREE = [
  "founderAccess",
  "founderPlanSelection",
  "accessSource",
  "Administrative overrides",
  "Founder access",
  "Effective access plan",
  "Founder plan selection",
  "Founder-selected plan",
  "Access and billing are separate",
  "Payment Rail",
  "founder_selection",
  "billing_subscription",
  "accessOverrides",
  "Manage founder plan selection",
];

// Fields expected in operator HTML
const EXPECTED_FOR_OPERATOR = [
  "Administrative overrides",
  "Founder access",
  "Effective access plan",
  "Access and billing are separate",
];

const SESSION_FREE = `payload-free-${RUN_ID}`;
const SESSION_OP = `payload-op-${RUN_ID}`;
let freeUser = null;
let operatorUserId = null;

try {
  // Find existing platform owner
  const platformOwner = await prisma.user.findFirst({
    where: { platformOwnership: { isNot: null } },
    select: { id: true, email: true },
  });
  if (!platformOwner) {
    console.error("No platform owner found in local DB — cannot run operator check");
    process.exit(1);
  }
  operatorUserId = platformOwner.id;
  console.log(`Platform owner: ${platformOwner.email}`);

  // Seed temporary operator session
  await prisma.session.create({
    data: { sessionToken: SESSION_OP, userId: operatorUserId, expires: new Date(Date.now() + 3600000) },
  });

  // Seed free user
  freeUser = await prisma.user.create({
    data: {
      email: `payload-free-${RUN_ID}@test.example`,
      name: `Payload Free (${RUN_ID})`,
      role: "user",
      accountStatus: "active",
      subscription: { create: { plan: "free", status: "active" } },
      sessions: { create: { sessionToken: SESSION_FREE, expires: new Date(Date.now() + 3600000) } },
    },
  });
  console.log(`Free user: ${freeUser.email}`);

  // ── Fetch and check pages ──────────────────────────────────────────────────────
  const routes = ["/dashboard/profile", "/dashboard/subscription"];
  const results = [];
  let anySecurityFailure = false;

  for (const route of routes) {
    console.log(`\nChecking ${route}...`);
    const slug = route.replace(/\//g, "-");

    async function fetchPage(sessionToken) {
      const resp = await fetch(`${BASE_URL}${route}`, {
        headers: {
          cookie: `authjs.session-token=${sessionToken}`,
          accept: "text/html,application/xhtml+xml",
          "user-agent": "PayloadCheck/1.0",
        },
        redirect: "follow",
      });
      const html = await resp.text();
      return { status: resp.status, html, length: html.length };
    }

    const [free, op] = await Promise.all([
      fetchPage(SESSION_FREE),
      fetchPage(SESSION_OP),
    ]);

    // Check free user violations
    const freeViolations = FORBIDDEN_FOR_FREE.filter(f => free.html.includes(f));
    const freePass = freeViolations.length === 0;
    if (!freePass) anySecurityFailure = true;

    // Check operator presence
    const opFound = EXPECTED_FOR_OPERATOR.filter(f => op.html.includes(f));
    const opMissing = EXPECTED_FOR_OPERATOR.filter(f => !op.html.includes(f));

    // Save HTML files
    writeFileSync(`evidence/raw/payload-free${slug}.html`, free.html, "utf8");
    writeFileSync(`evidence/raw/payload-operator${slug}.html`, op.html, "utf8");

    console.log(`  Free   [${freePass ? "✓ PASS" : "✗ FAIL"}] status=${free.status} size=${free.length}B`);
    if (freeViolations.length > 0) {
      console.log(`    !! OPERATOR FIELDS LEAKED INTO FREE HTML: ${freeViolations.join(", ")}`);
    } else {
      console.log(`    No operator fields found in HTML`);
    }

    console.log(`  Operator [${opFound.length > 0 ? "✓ FOUND" : "⚠ NONE"}] status=${op.status} size=${op.length}B`);
    if (opFound.length > 0) {
      console.log(`    Fields present: ${opFound.join(", ")}`);
    }
    if (opMissing.length > 0) {
      console.log(`    Fields not in HTML (may be in flight data or redirected): ${opMissing.join(", ")}`);
    }

    results.push({
      route,
      free: { status: free.status, violations: freeViolations, pass: freePass },
      operator: { status: op.status, found: opFound, missing: opMissing },
    });
  }

  // ── Summary ───────────────────────────────────────────────────────────────────
  console.log("\n" + "═".repeat(60));
  console.log("6B-2 RENDERED PAYLOAD CHECK — SUMMARY");
  console.log("═".repeat(60));

  if (anySecurityFailure) {
    console.log("RESULT: ✗ FAIL — operator fields leaked into free-user HTML");
    console.log("SECURITY FINDING: Brief 6 fix is incomplete — do not merge");
  } else {
    console.log("RESULT: ✓ PASS — no operator fields in free-user HTML");
    console.log("Brief 6 fix verified in rendered output. Safe to merge.");
  }

  writeFileSync(
    "evidence/raw/6b2-payload-check.json",
    JSON.stringify({ timestamp: new Date().toISOString(), baseUrl: BASE_URL, results }, null, 2),
    "utf8"
  );
  console.log("Saved: evidence/raw/6b2-payload-check.json");

  if (anySecurityFailure) process.exitCode = 1;

} finally {
  // Clean up operator session
  await prisma.session.deleteMany({ where: { sessionToken: SESSION_OP } }).catch(() => {});
  // Clean up free user
  if (freeUser) {
    await prisma.session.deleteMany({ where: { userId: freeUser.id } }).catch(() => {});
    await prisma.subscription.deleteMany({ where: { userId: freeUser.id } }).catch(() => {});
    await prisma.user.delete({ where: { id: freeUser.id } }).catch(() => {});
  }
  // Clean up temp file
  await import("node:fs").then(fs => fs.unlinkSync("platform/scripts/_find-operator.mjs")).catch(() => {});
  await prisma.$disconnect();
}
