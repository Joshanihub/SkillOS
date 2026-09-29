import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { buildRemoteMcpConfig, GET } from "./route";

describe("MCP config route (/api/mcp/config)", () => {
  it("does not export a shared MCP token or unverified local connector configuration", () => {
    const payload = JSON.stringify(buildRemoteMcpConfig("https://SkillOS Labs Inc.example"));

    assert.match(payload, /https:\/\/SkillOS Labs Inc\.example\/api\/mcp/);
    assert.equal(payload.includes("MCP_AUTH_TOKEN"), false);
    assert.equal(payload.includes("Authorization"), false);
    assert.equal(payload.includes("server-github"), false);
    assert.equal(payload.includes("server-postgres"), false);
  });

  it("requires an authenticated browser session before returning connection configuration", async () => {
    const response = await GET(new NextRequest("http://localhost:3000/api/mcp/config"));
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      error: "Authentication required to download MCP configuration",
      code: "UNAUTHENTICATED",
    });
  });
});
