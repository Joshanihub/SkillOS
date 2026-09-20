import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GET, POST } from "./route";
import { NextRequest } from "next/server";

describe("MCP Gateway API Route (/api/mcp)", () => {
  it("GET /api/mcp returns protocol discovery and tools metadata", async () => {
    const res = await GET();
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.status, "ok");
    assert.equal(data.service, "skillos-mcp-gateway");
    assert.equal(data.version, "3.0.0");
    assert.equal(data.toolsCount, 8);
    assert.ok(Array.isArray(data.tools));
    assert.equal(data.tools.length, 8);
  });

  it("POST /api/mcp handles 'initialize' method", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {},
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.jsonrpc, "2.0");
    assert.equal(data.id, 1);
    assert.equal(data.result.serverInfo.name, "skillos-mcp-gateway");
    assert.equal(data.result.serverInfo.version, "3.0.0");
    assert.ok(data.result.capabilities.tools);
  });

  it("POST /api/mcp handles 'tools/list' method", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.jsonrpc, "2.0");
    assert.equal(data.id, 2);
    assert.ok(Array.isArray(data.result.tools));
    assert.equal(data.result.tools.length, 8);
    const names = data.result.tools.map((t: any) => t.name);
    assert.ok(names.includes("activate_skill"));
    assert.ok(names.includes("list_skills"));
    assert.ok(names.includes("list_connectors"));
    assert.ok(names.includes("test_connector"));
  });

  it("POST /api/mcp handles 'tools/call' for list_connectors", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "list_connectors",
          arguments: {},
        },
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.id, 3);
    assert.ok(data.result.content[0].text.includes("Available SkillOS Tool Connectors"));
    assert.ok(data.result.content[0].text.includes("M-Pesa (Daraja)"));
    assert.ok(data.result.content[0].text.includes("PostgreSQL"));
  });

  it("POST /api/mcp handles 'ping' method", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "ping",
      }),
    });

    const res = await POST(req);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.id, 4);
    assert.deepEqual(data.result, {});
  });

  it("POST /api/mcp rejects unrecognised method with -32601", async () => {
    const req = new NextRequest("http://localhost:3000/api/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 5,
        method: "unsupported_method",
      }),
    });

    const res = await POST(req);
    const data = await res.json();
    assert.equal(data.id, 5);
    assert.equal(data.error.code, -32601);
  });
});
