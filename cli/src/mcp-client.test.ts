import test from "node:test";
import assert from "node:assert/strict";
import { createMcpSession, executeMcpTool } from "./mcp-client";

test("MCP Client — initializes persistent stdio session with local runtime", async () => {
  const session = await createMcpSession({ transport: "stdio" });
  assert.equal(session.transport, "stdio");

  try {
    // 1. List tools
    const tools = await session.listTools();
    assert.ok(Array.isArray(tools));
    assert.ok(tools.length > 0, "Expected at least 1 tool in runtime");
    const hasActivate = tools.some((t) => t.name === "activate_skill");
    assert.ok(hasActivate, "Runtime should expose activate_skill");

    // 2. Multi-turn / chained call on the SAME open session (no re-spawn overhead)
    const result1 = await session.callTool("activate_skill", {
      skill_name: "software_architect",
    });
    assert.equal(result1.isError, false);
    assert.ok(
      result1.content.includes("Software Architect") ||
        result1.content.includes("Component 2") ||
        result1.content.length > 50,
      "Expected valid skill system prompt"
    );

    // Second call on the same active session
    const result2 = await session.callTool("list_skills", {});
    assert.equal(result2.isError, false);
    assert.ok(result2.content.length > 0);
  } finally {
    await session.close();
  }
});

test("MCP Client — multi-turn stress: maintains session across sequential tool calls", async () => {
  const session = await createMcpSession({ transport: "stdio" });
  try {
    const skillList = ["systems_thinking", "software_architect", "cybersecurity-specialist"];
    for (const skill of skillList) {
      const res = await session.callTool("activate_skill", { skill_name: skill });
      assert.equal(res.isError, false, `Failed activating ${skill}: ${res.content}`);
      assert.ok(res.content.length > 20);
    }
  } finally {
    await session.close();
  }
});

test("MCP Client — error resilience: invalid tool call does not crash persistent session", async () => {
  const session = await createMcpSession({ transport: "stdio" });
  try {
    // Calling with nonexistent skill should return gracefully or error flag without killing process
    const errorRes = await session.callTool("activate_skill", {
      skill_name: "nonexistent_skill_xyz_123",
    });
    assert.ok(errorRes.isError || errorRes.content.toLowerCase().includes("not found"));

    // Crucial: Subsequent valid call on the SAME session MUST still succeed!
    const validRes = await session.callTool("activate_skill", {
      skill_name: "systems_thinking",
    });
    assert.equal(validRes.isError, false);
    assert.ok(validRes.content.length > 20);
  } finally {
    await session.close();
  }
});

test("MCP Client — concurrency: handles concurrent parallel requests on same session", async () => {
  const session = await createMcpSession({ transport: "stdio" });
  try {
    const [r1, r2, r3] = await Promise.all([
      session.callTool("list_skills", {}),
      session.callTool("activate_skill", { skill_name: "software_architect" }),
      session.callTool("list_connectors", {}),
    ]);
    assert.equal(r1.isError, false);
    assert.equal(r2.isError, false);
    assert.equal(r3.isError, false);
  } finally {
    await session.close();
  }
});

test("MCP Client — executeMcpTool executes single-shot with auto teardown", async () => {
  const result = await executeMcpTool(
    "activate_skill",
    { skill_name: "systems_thinking" },
    { transport: "stdio" }
  );
  assert.equal(result.isError, false);
  assert.ok(result.content.length > 0);
});

test("MCP Client — HttpMcpSession requires API key when connecting to remote", async () => {
  await assert.rejects(
    async () => {
      await createMcpSession({
        transport: "http",
        apiKey: "",
        remoteUrl: "http://localhost:3000",
      });
    },
    { message: /SKILLOS_API_KEY is not set/ }
  );
});

test("MCP Client — close is idempotent", async () => {
  const session = await createMcpSession({ transport: "stdio" });
  await session.close();
  // Second close should resolve cleanly without throwing
  await assert.doesNotReject(async () => {
    await session.close();
  });
});
