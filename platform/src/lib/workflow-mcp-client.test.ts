import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { NextRequest } from "next/server";
import { prisma } from "./prisma";
import { buildWorkflowMcpClient, getWorkflowMcpEndpoint } from "./workflow-executor";
import { verifyWorkflowMcpToken } from "./workflow-mcp-auth";
import { GET, POST } from "../app/api/mcp/route";

const originalEnvironment = {
  nodeEnv: process.env.NODE_ENV,
  authSecret: process.env.AUTH_SECRET,
  publicUrl: process.env.NEXT_PUBLIC_URL,
  mcpServerUrl: process.env.MCP_SERVER_URL,
};

after(() => {
  if (originalEnvironment.nodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
  else Reflect.set(process.env, "NODE_ENV", originalEnvironment.nodeEnv);
  if (originalEnvironment.authSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = originalEnvironment.authSecret;
  if (originalEnvironment.publicUrl === undefined) delete process.env.NEXT_PUBLIC_URL;
  else process.env.NEXT_PUBLIC_URL = originalEnvironment.publicUrl;
  if (originalEnvironment.mcpServerUrl === undefined) delete process.env.MCP_SERVER_URL;
  else process.env.MCP_SERVER_URL = originalEnvironment.mcpServerUrl;
});

test("production workflow endpoint ignores stale or missing MCP_SERVER_URL", () => {
  Reflect.set(process.env, "NODE_ENV", "production");
  process.env.NEXT_PUBLIC_URL = "https://skillos.example";
  process.env.MCP_SERVER_URL = "https://legacy-runtime.example/sse";
  assert.equal(getWorkflowMcpEndpoint().href, "https://skillos.example/api/mcp");

  delete process.env.MCP_SERVER_URL;
  assert.equal(getWorkflowMcpEndpoint().href, "https://skillos.example/api/mcp");
});

test("workflow MCP client connects to the Streamable HTTP route with fresh owner-scoped tokens", async () => {
  process.env.AUTH_SECRET = "workflow-mcp-client-test-secret-with-at-least-32-bytes";
  process.env.NEXT_PUBLIC_URL = "https://skillos.example";
  process.env.MCP_SERVER_URL = "https://skillos.example/api/mcp";

  type LookupDelegate = { findUnique: (...args: unknown[]) => Promise<unknown> };
  const runDelegate = prisma.workflowRun as unknown as LookupDelegate;
  const userDelegate = prisma.user as unknown as LookupDelegate;
  const originalRunLookup = runDelegate.findUnique;
  const originalUserLookup = userDelegate.findUnique;
  runDelegate.findUnique = async () => ({
    status: "running",
    workflow: { id: "workflow-client-test", userId: "owner-client-test", orgId: null, status: "ready" },
  });
  userDelegate.findUnique = async () => ({
    role: "user",
    accountStatus: "active",
    platformOwnership: null,
    founderSubscriptionSelection: null,
    subscription: null,
    accessOverrides: [],
  });

  const issuedTokens: string[] = [];
  const clientFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    const bearer = headers.get("authorization");
    if (!bearer?.startsWith("Bearer ")) throw new Error("Workflow MCP request is missing its bearer token.");
    issuedTokens.push(bearer.slice("Bearer ".length));

    const request = new NextRequest(input, {
      method: init?.method,
      headers,
      body: init?.body,
      signal: init?.signal ?? undefined,
    });
    return request.method === "GET" ? GET(request) : POST(request);
  };

  const { client, transport } = buildWorkflowMcpClient({
    runId: "run-client-test",
    workflowId: "workflow-client-test",
    userId: "owner-client-test",
    orgId: null,
    allowedSkillNames: ["software_architect"],
  }, clientFetch);

  try {
    await client.connect(transport);
    const tools = await client.listTools();
    assert.ok(tools.tools.some((tool) => tool.name === "activate_skill"));

    await assert.rejects(
      () => client.callTool({ name: "workflow_list", arguments: {} }),
      /Workflow-scoped authorization permits only activation/i,
    );

    assert.ok(issuedTokens.length >= 3, "initialize and tool requests should each receive authorization");
    const claims = await Promise.all(issuedTokens.map((token) => verifyWorkflowMcpToken(token)));
    assert.ok(claims.every((claim) => claim?.userId === "owner-client-test"));
    assert.ok(claims.every((claim) => claim?.workflowId === "workflow-client-test"));
    assert.ok(claims.every((claim) => claim?.runId === "run-client-test"));
    assert.ok(claims.every((claim) => claim?.allowedSkillNames.includes("software_architect")));
    assert.ok(new Set(issuedTokens).size > 1, "the transport should mint a fresh short-lived token per request");
  } finally {
    await transport.close();
    runDelegate.findUnique = originalRunLookup;
    userDelegate.findUnique = originalUserLookup;
  }
});
