import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET } from "./route";

describe("MCP config route (/api/mcp/config)", () => {
  it("fails closed when MCP authentication is not configured", async () => {
    const originalToken = process.env.MCP_AUTH_TOKEN;
    delete process.env.MCP_AUTH_TOKEN;

    try {
      const response = await GET(new NextRequest("http://localhost:3000/api/mcp/config"));
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), {
        error: "MCP authentication is not configured",
        code: "MCP_AUTH_NOT_CONFIGURED",
      });
    } finally {
      if (originalToken === undefined) delete process.env.MCP_AUTH_TOKEN;
      else process.env.MCP_AUTH_TOKEN = originalToken;
    }
  });
});
