import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const endpoint = new URL(process.env.MCP_URL ?? "http://127.0.0.1:3000/api/mcp");

function resultText(result) {
  return (result.content ?? [])
    .filter((item) => item.type === "text")
    .map((item) => item.text)
    .join("\n");
}

async function main() {
  const client = new Client({ name: "skillos-nightly-conformance", version: "1.0.0" }, { capabilities: {} });
  const transport = new StreamableHTTPClientTransport(endpoint);

  try {
    await client.connect(transport);

    const { tools } = await client.listTools();
    const toolNames = new Set(tools.map((tool) => tool.name));
    for (const requiredTool of ["list_skills", "activate_skill", "system_health"]) {
      assert.ok(toolNames.has(requiredTool), `MCP tools/list omitted ${requiredTool}`);
    }

    const catalog = await client.callTool({ name: "list_skills", arguments: { search: "agentic" } });
    assert.notEqual(catalog.isError, true, `list_skills failed: ${resultText(catalog)}`);
    assert.match(resultText(catalog), /agentic/i, "list_skills returned no matching registry entry");

    const health = await client.callTool({ name: "system_health", arguments: {} });
    assert.notEqual(health.isError, true, `system_health failed: ${resultText(health)}`);
    const healthReport = resultText(health);
    assert.match(healthReport, /\*\*Status:\*\* Activation prerequisites passed;/, "system_health did not report passed activation prerequisites");
    assert.match(healthReport, /\*\*Database:\*\* SELECT 1 succeeded/, "system_health did not verify database connectivity");
    assert.match(healthReport, /\*\*Registry artifacts:\*\* PASS/, "system_health did not verify registry artifacts");
    assert.match(healthReport, /\*\*Entitlement metadata coverage:\*\* PASS/, "system_health found missing entitlement metadata");
    assert.match(healthReport, /\*\*Artifact canary:\*\* PASS/, "system_health artifact canary failed");

    let activationResult;
    let activationError;
    try {
      activationResult = await client.callTool({
        name: "activate_skill",
        arguments: { skill_name: "agentic_orchestrator" },
      });
    } catch (error) {
      activationError = error;
    }

    if (activationError) {
      assert.equal(activationError.code, 401, "Unauthenticated activation failed with an unexpected HTTP status");
      assert.match(activationError.message, /AUTH_REQUIRED|authentication/i, "Unauthenticated activation lacked an auth error");
    } else {
      assert.equal(activationResult.isError, true, "activate_skill unexpectedly accepted an unauthenticated caller");
      assert.match(resultText(activationResult), /auth/i, "unauthenticated activation failed without an authentication error");
    }

    console.log("PASS: Streamable HTTP initialize, tool discovery, public catalog search, activation prerequisites, and activation auth gate");
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error("Cold-agent conformance failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
