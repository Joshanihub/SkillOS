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
