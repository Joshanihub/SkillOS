import assert from "node:assert/strict";
import test from "node:test";
import { buildRemoteMcpConfig } from "./remote-mcp-config";

test("remote MCP config points to the hosted Streamable HTTP route without shared credentials", () => {
  const configuration = buildRemoteMcpConfig("https://example.test");
  assert.deepEqual(configuration, {
    mcpServers: {
      skillos: {
        url: "https://example.test/api/mcp",
        description: "SkillOS Labs Inc cloud MCP gateway — sign in with OAuth or configure a user-scoped API key in your MCP client.",
      },
    },
  });
  assert.equal(JSON.stringify(configuration).includes("token"), false);
});
