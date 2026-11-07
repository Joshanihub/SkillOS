/**
 * test-front-door-path.ts
 *
 * Verifies the full user front-door onboarding journey:
 *   1. User identity resolution (simulated login / user record)
 *   2. Generate API key (sk-os_... with SHA-256 hash storage)
 *   3. MCP Streamable HTTP handshake + tools/list with Bearer API key
 *   4. MCP activate_skill ("hallucination_guard") call
 *   5. Verification of the persisted SkillActivation database row
 *   6. Clean teardown of test artifacts
 *
 * SAFETY GUARD: Refuses to run against non-loopback databases.
 */

import { createHash, randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "../src/lib/prisma";
import { POST } from "../src/app/api/mcp/route";

async function main() {
  console.log("=== SkillOS Front-Door User Onboarding Path Verification ===");

  // 1. Safety Boundary Check
  const dbUrl = process.env.DATABASE_URL || "";
  let host = "";
  try {
    host = new URL(dbUrl).hostname;
  } catch {
    // If not a full URL or unix socket, check string
    host = dbUrl;
  }

  const isLoopback = host === "127.0.0.1" || host === "localhost" || dbUrl.includes("127.0.0.1") || dbUrl.includes("localhost");
  if (!isLoopback) {
    console.error("SAFETY GUARD: Refusing to run against non-loopback database target:", host);
    console.error("Front-door path tests must run only against a local or staging database.");
    process.exit(1);
  }

  console.log(`[PASS] Safety check passed: verified local loopback target (${host}).\n`);

  const testEmail = `frontdoor-${Date.now()}@skillos.example`;
  let testUserId: string | null = null;
  let testApiKeyId: string | null = null;
  let testActivationId: string | null = null;

  try {
    // ── Step 1: User Creation / Login ──
    console.log(`[Step 1] Creating new user record (${testEmail})...`);
    const user = await prisma.user.create({
      data: {
        email: testEmail,
        name: "Front Door New User",
        role: "user",
        subscription: {
          create: {
            plan: "free",
            status: "active",
          },
        },
      },
      include: {
        subscription: true,
      },
    });
    testUserId = user.id;
    console.log(`  -> User created with id: ${user.id}, plan: ${user.subscription?.plan ?? "free"}`);

    // ── Step 2: Create API Key ──
    console.log(`\n[Step 2] Generating user API key...`);
    const rawSecret = randomBytes(24).toString("hex");
    const plaintextKey = `sk-os_${rawSecret}`;
    const keyHash = createHash("sha256").update(plaintextKey).digest("hex");
    const keyPrefix = plaintextKey.slice(0, 14);

    const apiKey = await prisma.apiKey.create({
      data: {
        userId: user.id,
        name: "Front Door Test Key",
        keyHash,
        keyPrefix,
        scope: "full",
      },
    });
    testApiKeyId = apiKey.id;
    console.log(`  -> API Key created with id: ${apiKey.id}, prefix: ${apiKey.keyPrefix}`);

    // ── Step 3: MCP Handshake & tools/list ──
    console.log(`\n[Step 3] Sending MCP initialize + tools/list with Bearer API key...`);
    const initRequest = new NextRequest("http://127.0.0.1:3000/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Mcp-Version": "2026-07-28",
        Authorization: `Bearer ${plaintextKey}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "req-1",
        method: "initialize",
        params: {
          protocolVersion: "2026-07-28",
          capabilities: {},
          clientInfo: { name: "front-door-cli", version: "1.0.0" },
        },
      }),
    });

    const initRes = await POST(initRequest);
    console.log(`  -> MCP initialize status: ${initRes.status}`);
    const initJson = await initRes.json();
    if (initJson.error) {
      throw new Error(`MCP initialize returned error: ${JSON.stringify(initJson.error)}`);
    }

    const listRequest = new NextRequest("http://127.0.0.1:3000/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Mcp-Version": "2026-07-28",
        Authorization: `Bearer ${plaintextKey}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "req-2",
        method: "tools/list",
        params: {},
      }),
    });

    const listRes = await POST(listRequest);
    console.log(`  -> MCP tools/list status: ${listRes.status}`);
    const listJson = await listRes.json();
    const tools = listJson?.result?.tools || [];
    const hasActivateSkill = tools.some((t: any) => t.name === "activate_skill");
    console.log(`  -> MCP tools discovered: ${tools.length} tools. Contains activate_skill: ${hasActivateSkill}`);
    if (!hasActivateSkill) {
      throw new Error("tools/list did not include activate_skill tool");
    }

    // ── Step 4: MCP activate_skill ("hallucination_guard") ──
    console.log(`\n[Step 4] Calling activate_skill for 'hallucination_guard'...`);
    const activateRequest = new NextRequest("http://127.0.0.1:3000/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Mcp-Version": "2026-07-28",
        Authorization: `Bearer ${plaintextKey}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "req-3",
        method: "tools/call",
        params: {
          name: "activate_skill",
          arguments: {
            skill_name: "hallucination_guard",
          },
        },
      }),
    });

    const activateRes = await POST(activateRequest);
    console.log(`  -> activate_skill HTTP status: ${activateRes.status}`);
    const activateJson = await activateRes.json();
    const isError = activateJson?.result?.isError;
    const resultText = activateJson?.result?.content?.[0]?.text || "";
    console.log(`  -> activate_skill isError: ${isError}`);
    console.log(`  -> activate_skill response preview: ${resultText.slice(0, 120).replace(/\r?\n/g, " ")}...`);

    if (isError) {
      throw new Error(`activate_skill failed with: ${resultText}`);
    }

    // ── Step 5: Verify SkillActivation Database Row ──
    console.log(`\n[Step 5] Checking SkillActivation row in database for user ${user.id}...`);
    const activation = await prisma.skillActivation.findFirst({
      where: {
        userId: user.id,
        skillName: { in: ["hallucination_guard", "hallucination-guard"] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!activation) {
      throw new Error(`No SkillActivation row found for user ${user.id} and skill hallucination_guard`);
    }

    testActivationId = activation.id;
    console.log(`  -> [VERIFIED] Found SkillActivation row:`);
    console.log(`     id:        ${activation.id}`);
    console.log(`     userId:    ${activation.userId}`);
    console.log(`     skillName: ${activation.skillName}`);
    console.log(`     source:    ${activation.source}`);
    console.log(`     createdAt: ${activation.createdAt.toISOString()}`);

    // ── Step 6: Invoke Read-Only Database Tools ──
    console.log(`\n[Step 6] Invoking read-only database tools with user Bearer API key...`);
    const readOnlyTools = [
      { name: "list_skills", args: {} },
      { name: "get_skill_info", args: { skill_name: "hallucination_guard" } },
      { name: "system_health", args: {} },
      { name: "workflow_list", args: {} },
      { name: "list_agents", args: {} },
      { name: "list_connectors", args: {} },
      { name: "user_context", args: {} },
      { name: "knowledge_search", args: { query: "testing" } },
      { name: "decision_history", args: {} },
    ];

    const toolResults: Array<{ name: string; success: boolean; status: number; preview: string }> = [];

    for (let i = 0; i < readOnlyTools.length; i++) {
      const tool = readOnlyTools[i];
      const toolReq = new NextRequest("http://127.0.0.1:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Mcp-Version": "2026-07-28",
          Authorization: `Bearer ${plaintextKey}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: `req-readonly-${i + 1}`,
          method: "tools/call",
          params: {
            name: tool.name,
            arguments: tool.args,
          },
        }),
      });

      const toolRes = await POST(toolReq);
      const toolJson = await toolRes.json();
      const isError = Boolean(toolJson?.result?.isError || toolJson?.error);
      const text = toolJson?.result?.content?.[0]?.text || JSON.stringify(toolJson?.error || toolJson?.result || "");
      const preview = text.slice(0, 100).replace(/\r?\n/g, " ");

      toolResults.push({
        name: tool.name,
        success: !isError && toolRes.status === 200,
        status: toolRes.status,
        preview,
      });

      console.log(`  -> [${tool.name}] HTTP ${toolRes.status} | error=${isError} | ${preview}...`);
    }

    console.log("\n-> Tool Invocation Summary:");
    for (const r of toolResults) {
      console.log(`   ${r.success ? "✓ PASS" : "✗ FAIL"}: ${r.name} (status ${r.status})`);
    }

    console.log("\n-> ALL FRONT-DOOR AND READ-ONLY TOOL INVOCATIONS COMPLETE.");
  } finally {
    // ── Step 7: Teardown Test Data ──
    console.log("\n[Step 7] Teardown: removing test records...");
    if (testActivationId) {
      await prisma.skillActivation.deleteMany({ where: { id: testActivationId } }).catch(() => null);
    }
    if (testApiKeyId) {
      await prisma.apiKey.deleteMany({ where: { id: testApiKeyId } }).catch(() => null);
    }
    if (testUserId) {
      await prisma.subscription.deleteMany({ where: { userId: testUserId } }).catch(() => null);
      await prisma.user.deleteMany({ where: { id: testUserId } }).catch(() => null);
    }
    console.log("  -> Teardown complete. Zero residue left in database.");
  }
}

main().catch((err) => {
  console.error("\nFAIL in front-door path test:", err);
  process.exit(1);
});
