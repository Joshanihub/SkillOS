/**
 * full-route-sweep.mjs
 *
 * Follow-up 6b Task 1: Full Route Authorization Sweep over all 186 API routes.
 *
 * Runs on local database only.
 * Seeds:
 *   - User A (free user)
 *   - User B (victim free user) with private Org, Ticket, Workflow, Invoice, Delegation, API Key
 *
 * Calls every route and method as:
 *   1. Anonymous (no session)
 *   2. User A (own credentials)
 *   3. User A accessing User B's resources (for routes with parameter IDs)
 *
 * Flags any 2xx outside the public allowlist, or any cross-user read as a SECURITY FINDING.
 */

import { PrismaClient } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";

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

const SESSION_A = `sweep-a-${RUN_ID}`;
const SESSION_B = `sweep-b-${RUN_ID}`;

// ── Known Public Routes Allowlist ──────────────────────────────────────────────
const PUBLIC_ALLOWLIST = new Set([
  "GET /api/health",
  "GET /api/skills",
  "GET /api/skills/graph",
  "GET /api/skills/manifests/[skillName]",
  "GET /api/mcp",
  "POST /api/mcp",
  "GET /api/mcp/config",
  "GET /api/auth/[...nextauth]",
  "POST /api/auth/[...nextauth]",
  "GET /api/oauth/jwks",
  "POST /api/oauth/token",
  "GET /api/oauth/userinfo",
  "GET /api/changelog",
  "GET /api/changelog/latest",
  "GET /api/changelog/feed.xml",
  "GET /api/conformance/badge/[tool]",
  "GET /api/conformance/matrix",
  "POST /api/contact",
  "POST /api/waitlist",
  "POST /api/billing/webhook",
  "POST /api/billing/paystack/webhook",
  "POST /api/inngest",
  "PUT /api/inngest",
  "GET /api/inngest",
  "POST /api/webhooks/github",
  "GET /api/agent-passport/consortium-registry",
  "GET /api/agent-passport/ledger",
  "GET /api/agent-passport/ledger/stream",
  "POST /api/agent-passport/ledger/verify",
  "GET /api/agent-passport/revocation-mrl",
  "POST /api/agent-passport/verify",
  "GET /api/agent-passport/provenance/model",
  "GET /api/agent-passport/receipts",
  "GET /api/governance/metrics",
  "GET /api/governance/registry",
  "GET /api/marketplace/mcp",
  "GET /api/workflow-templates",
  "GET /api/connectors",
]);

async function main() {
  console.log("=".repeat(80));
  console.log(`FULL ROUTE AUTHORIZATION SWEEP (Run ${RUN_ID})`);
  console.log(`Target: ${BASE_URL} | DB: ${dbUrl.hostname}:${dbUrl.port}`);
  console.log("=".repeat(80));

  let userA, userB, orgB, ticketB, workflowB, workflowRunB, invoiceB, delegationB, apiKeyB;

  try {
    // ── 1. Seed User A ──
    userA = await prisma.user.create({
      data: {
        email: `usera-${RUN_ID}@test.example`,
        name: `User A (${RUN_ID})`,
        role: "user",
        accountStatus: "active",
        subscription: { create: { plan: "free", status: "active" } },
        sessions: { create: { sessionToken: SESSION_A, expires: new Date(Date.now() + 86400000) } },
      },
    });

    // ── 2. Seed User B with resources ──
    userB = await prisma.user.create({
      data: {
        email: `userb-${RUN_ID}@test.example`,
        name: `User B (${RUN_ID})`,
        role: "user",
        accountStatus: "active",
        subscription: { create: { plan: "free", status: "active" } },
        sessions: { create: { sessionToken: SESSION_B, expires: new Date(Date.now() + 86400000) } },
      },
    });

    orgB = await prisma.orgAccount.create({
      data: {
        name: `Org B (${RUN_ID})`,
        slug: `org-b-${RUN_ID}`,
        plan: "team",
        members: { create: { userId: userB.id, role: "owner", joinedAt: new Date() } },
      },
    });

    ticketB = await prisma.supportTicket.create({
      data: {
        ticketNumber: `TICK-${RUN_ID}`,
        userId: userB.id,
        name: userB.name,
        email: userB.email,
        subject: `Secret Ticket B ${RUN_ID}`,
        message: "Confidential ticket message from user B",
        category: "billing",
        status: "open",
        priority: "normal",
      },
    });

    workflowB = await prisma.workflow.create({
      data: {
        userId: userB.id,
        name: `Secret Workflow B ${RUN_ID}`,
        status: "draft",
        triggerType: "manual",
        definition: "{}",
      },
    });

    workflowRunB = await prisma.workflowRun.create({
      data: {
        workflowId: workflowB.id,
        initiatedBy: userB.id,
        status: "pending",
        input: JSON.stringify({ secret: "user-b-confidential" }),
      },
    });

    invoiceB = await prisma.invoice.create({
      data: {
        userId: userB.id,
        reference: `INV-B-${RUN_ID}`,
        plan: "pro",
        interval: "monthly",
        amount: 2900,
        subtotal: 2900,
        total: 2900,
        currency: "USD",
        status: "paid",
        periodStart: new Date(),
        periodEnd: new Date(Date.now() + 2592000000),
      },
    });

    delegationB = await prisma.userActionDelegation.create({
      data: {
        userId: userB.id,
        deploymentId: `dep-b-${RUN_ID}`,
        action: "run_analysis",
        scope: { read: true, write: true },
      },
    });

    apiKeyB = await prisma.apiKey.create({
      data: {
        userId: userB.id,
        keyHash: `hash-b-${RUN_ID}`,
        keyPrefix: `sk_b_${RUN_ID.slice(0, 4)}`,
        name: `Key B ${RUN_ID}`,
      },
    });

    console.log(`Seeded User A (${userA.id}) and User B (${userB.id})`);

    // ── 3. Parameter Mapping ──
    const paramMap = {
      "[orgId]": orgB.id,
      "[slug]": orgB.slug,
      "[userId]": userB.id,
      "[id]": ticketB.id, // general id fallback
      "[ticketId]": ticketB.id,
      "[workflowId]": workflowB.id,
      "[runId]": workflowRunB.id,
      "[invoiceId]": invoiceB.id,
      "[skillName]": "hallucination-guard",
      "[skillId]": "hallucination-guard",
      "[overrideId]": "non-existent-override",
      "[addonId]": "test-addon",
      "[agentId]": "test-agent",
      "[executionId]": "test-exec",
      "[keyId]": apiKeyB.id,
      "[tool]": "system_health",
      "[itemId]": "test-item",
      "[entryId]": "test-entry",
      "[...nextauth]": "session",
    };

    // Load analyzed routes
    const routesData = JSON.parse(fs.readFileSync("evidence/raw/route-analysis.json", "utf8"));
    console.log(`Loaded ${routesData.length} routes for execution.\n`);

    const results = [];
    const securityFindings = [];

    let callIndex = 0;

    for (const r of routesData) {
      let resolvedUrl = r.route;
      let hasDynamicParam = false;
      for (const [placeholder, val] of Object.entries(paramMap)) {
        if (resolvedUrl.includes(placeholder)) {
          resolvedUrl = resolvedUrl.replaceAll(placeholder, val);
          hasDynamicParam = true;
        }
      }

      for (const method of r.methods) {
        callIndex++;
        const routeKey = `${method} ${r.route}`;
        const isPublicAllowed = PUBLIC_ALLOWLIST.has(routeKey);

        let expectedClass = r.classification;
        if (isPublicAllowed) expectedClass = "public";

        // Helper to do fetch with unique client IP to prevent edge rate-limiter false positives
        async function callRoute(cookie) {
          const headers = {
            Accept: "application/json",
            "User-Agent": "RouteSweep/1.0",
            "X-Forwarded-For": `10.99.${Math.floor(callIndex / 200)}.${callIndex % 200}`,
          };
          if (cookie) headers.cookie = cookie;
          if (method === "POST" || method === "PUT" || method === "PATCH") {
            headers["Content-Type"] = "application/json";
          }

          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 5000);
          try {
            const resp = await fetch(`${BASE_URL}${resolvedUrl}`, {
              method,
              headers,
              body: (method === "POST" || method === "PUT" || method === "PATCH") ? "{}" : undefined,
              redirect: "manual",
              signal: controller.signal,
            });
            clearTimeout(timeout);
            return resp.status;
          } catch (e) {
            clearTimeout(timeout);
            return `ERR:${e.name === "AbortError" ? "TIMEOUT" : e.message}`;
          }
        }

        // 1. Anon call
        const anonStatus = await callRoute(null);

        // 2. User A call
        const userAStatus = await callRoute(`authjs.session-token=${SESSION_A}`);

        // 3. User B resource call (if route had dynamic param pointing to User B)
        let userBResourceStatus = "-";
        if (hasDynamicParam) {
          userBResourceStatus = userAStatus; // User A calling User B's resource ID
        }

        // ── Security Evaluation ──
        let finding = null;

        // Check 1: Unexpected 2xx for anonymous on non-public route
        if (typeof anonStatus === "number" && anonStatus >= 200 && anonStatus < 300) {
          if (!isPublicAllowed) {
            finding = `ANONYMOUS_2XX_EXPOSURE: returned ${anonStatus} without auth`;
          }
        }

        // Check 2: Unexpected 2xx for normal user on operator route
        if (expectedClass === "operator" && typeof userAStatus === "number" && userAStatus >= 200 && userAStatus < 300) {
          finding = `OPERATOR_2XX_BYPASS: free user A received ${userAStatus} on operator endpoint`;
        }

        // Check 3: Cross-user read on private resource (User A accessing User B's resource returned 200)
        if (hasDynamicParam && typeof userBResourceStatus === "number" && userBResourceStatus >= 200 && userBResourceStatus < 300) {
          // Some routes like public skill manifests are public by design
          if (!isPublicAllowed) {
            finding = `CROSS_TENANT_LEAK: User A accessed User B resource and received 200`;
          }
        }

        if (finding) {
          securityFindings.push({ route: r.route, method, finding, anonStatus, userAStatus, userBResourceStatus });
          console.log(`🚨 SECURITY FINDING: ${method} ${r.route} -> ${finding}`);
        }

        results.push({
          route: r.route,
          method,
          expected: expectedClass,
          anon: anonStatus,
          userA: userAStatus,
          userBResource: userBResourceStatus,
          status: finding ? "FAIL" : "PASS",
        });
      }
    }

    // ── Summary Table ──
    console.log("\n" + "=".repeat(100));
    console.log(`SWEEP COMPLETE: ${results.length} method calls across ${routesData.length} routes`);
    console.log(`Security findings: ${securityFindings.length}`);
    console.log("=".repeat(100));

    // Write CSV
    const csvLines = ["route,method,expected,anon,userA,userBResource,verdict"];
    for (const res of results) {
      csvLines.push(`"${res.route}",${res.method},${res.expected},${res.anon},${res.userA},${res.userBResource},${res.status}`);
    }
    fs.writeFileSync("evidence/raw/full-route-sweep.csv", csvLines.join("\n"), "utf8");
    fs.writeFileSync("evidence/raw/full-route-sweep.json", JSON.stringify({ timestamp: new Date().toISOString(), total: results.length, findings: securityFindings, results }, null, 2), "utf8");
    console.log("Saved: evidence/raw/full-route-sweep.csv and .json");

  } finally {
    // Cleanup User A & B
    if (orgB) await prisma.orgAccount.deleteMany({ where: { id: orgB.id } }).catch(() => {});
    if (ticketB) await prisma.supportTicket.deleteMany({ where: { id: ticketB.id } }).catch(() => {});
    if (workflowRunB) await prisma.workflowRun.deleteMany({ where: { id: workflowRunB.id } }).catch(() => {});
    if (workflowB) await prisma.workflow.deleteMany({ where: { id: workflowB.id } }).catch(() => {});
    if (invoiceB) await prisma.invoice.deleteMany({ where: { id: invoiceB.id } }).catch(() => {});
    if (delegationB) await prisma.userActionDelegation.deleteMany({ where: { id: delegationB.id } }).catch(() => {});
    if (apiKeyB) await prisma.apiKey.deleteMany({ where: { id: apiKeyB.id } }).catch(() => {});
    if (userA) {
      await prisma.session.deleteMany({ where: { userId: userA.id } }).catch(() => {});
      await prisma.subscription.deleteMany({ where: { userId: userA.id } }).catch(() => {});
      await prisma.user.delete({ where: { id: userA.id } }).catch(() => {});
    }
    if (userB) {
      await prisma.session.deleteMany({ where: { userId: userB.id } }).catch(() => {});
      await prisma.subscription.deleteMany({ where: { userId: userB.id } }).catch(() => {});
      await prisma.user.delete({ where: { id: userB.id } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main();
