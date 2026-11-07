import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import {
  Client as ModernClient,
  StreamableHTTPClientTransport as ModernStreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { SignJWT } from "jose";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { NextRequest } from "next/server";
import { prisma } from "../../../lib/prisma";
import { MCP_MODERN_PROTOCOL_VERSION, MCP_SUPPORTED_PROTOCOL_VERSIONS } from "../../../lib/mcp-protocol";
import { MCP_TOOL_NAMES } from "../../../lib/mcp-conformance-inventory";
import { POST, GET, OPTIONS } from "./route";

test("/api/mcp preflight permits Bearer-capable remote origins without granting cookie credentials", async () => {
  const response = await OPTIONS(new NextRequest("https://skillos.example/api/mcp", {
    method: "OPTIONS",
    headers: {
      Origin: "https://chatgpt.com",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,content-type,mcp-method,mcp-name,mcp-protocol-version",
    },
  }));

  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://chatgpt.com");
  assert.match(response.headers.get("access-control-allow-methods") ?? "", /POST/);
  assert.match(response.headers.get("access-control-allow-headers") ?? "", /authorization/i);
  assert.match(response.headers.get("access-control-allow-headers") ?? "", /mcp-method/i);
  assert.match(response.headers.get("access-control-allow-headers") ?? "", /mcp-name/i);
  assert.equal(response.headers.get("access-control-allow-credentials"), null);
  assert.equal(response.headers.get("vary"), "Origin");
});

test("/api/mcp preflight rejects unsupported headers and methods", async () => {
  const unsupportedHeader = await OPTIONS(new NextRequest("https://skillos.example/api/mcp", {
    method: "OPTIONS",
    headers: {
      Origin: "https://chatgpt.com",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,x-unreviewed-header",
    },
  }));
  assert.equal(unsupportedHeader.status, 400);
  assert.equal(unsupportedHeader.headers.get("access-control-allow-origin"), null);

  const unsupportedMethod = await OPTIONS(new NextRequest("https://skillos.example/api/mcp", {
    method: "OPTIONS",
    headers: {
      Origin: "https://chatgpt.com",
      "Access-Control-Request-Method": "DELETE",
    },
  }));
  assert.equal(unsupportedMethod.status, 405);
  assert.equal(unsupportedMethod.headers.get("access-control-allow-origin"), null);
});

test("/api/mcp preflight grants cookie credentials only to a configured origin", async () => {
  const envKeys = ["NEXT_PUBLIC_URL", "NEXTAUTH_URL", "VERCEL_URL", "MCP_ALLOWED_ORIGINS"] as const;
  const originalValues = new Map(envKeys.map((key) => [key, process.env[key]]));
  for (const key of envKeys) delete process.env[key];
  process.env.NEXT_PUBLIC_URL = "https://skillos.example";

  try {
    const response = await OPTIONS(new NextRequest("https://skillos.example/api/mcp", {
      method: "OPTIONS",
      headers: {
        Origin: "https://skillos.example",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    }));

    assert.equal(response.status, 204);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://skillos.example");
    assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  } finally {
    for (const key of envKeys) {
      const originalValue = originalValues.get(key);
      if (originalValue === undefined) delete process.env[key];
      else process.env[key] = originalValue;
    }
  }
});

test("/api/mcp rejects opaque and malformed preflight origins", async () => {
  for (const origin of ["null", "not-an-origin"]) {
    const response = await OPTIONS(new NextRequest("https://skillos.example/api/mcp", {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
      },
    }));
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
  }
});

test("/api/mcp completes a Streamable HTTP handshake and tools/list with the MCP SDK", async () => {
  const endpoint = new URL("https://skillos.example/api/mcp");
  const discoveryResponse = await GET(new NextRequest(endpoint));
  const discoveryBody = await discoveryResponse.json();
  assert.equal(discoveryResponse.status, 200);
  assert.ok(discoveryBody.skillsCount > 0, "discovery reports the filtered canonical registry count");
  assert.deepEqual(discoveryBody.supportedProtocolVersions, MCP_SUPPORTED_PROTOCOL_VERSIONS);

  const transport = new StreamableHTTPClientTransport(endpoint, {
    fetch: async (input, init) => {
      const request = new NextRequest(input, {
        method: init?.method,
        headers: init?.headers,
        body: init?.body,
        signal: init?.signal ?? undefined,
      });
      return request.method === "GET" ? GET(request) : POST(request);
    },
  });
  const client = new Client({ name: "workflow-transport-test", version: "1.0.0" }, { capabilities: {} });

  try {
    await client.connect(transport);
    const result = await client.listTools();
    assert.ok(result.tools.some((tool) => tool.name === "activate_skill"));

    const optionalEventStream = await GET(new NextRequest(endpoint, {
      method: "GET",
      headers: { Accept: "text/event-stream" },
    }));
    assert.equal(optionalEventStream.status, 405);
    assert.equal(optionalEventStream.headers.get("allow"), "POST");
  } finally {
    await transport.close();
  }
});

test("/api/mcp negotiates the modern MCP protocol and executes the shared tool dispatcher", async () => {
  const endpoint = new URL("https://skillos.example/api/mcp");
  const transport = new ModernStreamableHTTPClientTransport(endpoint, {
    fetch: async (input, init) => {
      const request = new NextRequest(input, {
        method: init?.method,
        headers: init?.headers,
        body: init?.body,
        signal: init?.signal ?? undefined,
      });
      return request.method === "GET" ? GET(request) : POST(request);
    },
  });
  const client = new ModernClient(
    { name: "skillos-modern-protocol-test", version: "1.0.0" },
    { capabilities: {}, versionNegotiation: { mode: "auto" } },
  );

  try {
    await client.connect(transport);
    assert.equal(client.getProtocolEra(), "modern");

    const listed = await client.listTools();
    const listedNames = listed.tools.map((tool) => tool.name).sort();
    const expectedNames = [...MCP_TOOL_NAMES].sort();
    const expectedSet = new Set<string>(MCP_TOOL_NAMES);
    const listedSet = new Set<string>(listedNames);
    const missingFromListed = expectedNames.filter((name) => !listedSet.has(name));
    const unexpectedInListed = listedNames.filter((name) => !expectedSet.has(name));
    if (missingFromListed.length > 0 || unexpectedInListed.length > 0) {
      assert.fail(
        `MCP tools/list mismatch with MCP_TOOL_NAMES:\n` +
        `  Missing from runtime: ${missingFromListed.join(", ") || "(none)"}\n` +
        `  Unexpected in runtime: ${unexpectedInListed.join(", ") || "(none)"}`
      );
    }
    assert.equal(listed.tools.length, MCP_TOOL_NAMES.length);
    assert.deepEqual(listedNames, expectedNames);
    assert.ok(listed.tools.some((tool) => tool.name === "activate_skill"));

    const result = await client.callTool({ name: "list_skills", arguments: { search: "software" } });
    assert.notEqual(result.isError, true);
    const report = (result.content ?? [])
      .flatMap((block) => block.type === "text" ? [block.text] : [])
      .join("\n");
    assert.match(report, /SkillOS Labs Inc Registry/);
    assert.match(report, /Software Architect/i);

    const invalidActivation = await client.callTool({ name: "activate_skill", arguments: {} });
    assert.equal(invalidActivation.isError, true);
    const validationMessage = (invalidActivation.content ?? [])
      .flatMap((block) => block.type === "text" ? [block.text] : [])
      .join("\n");
    assert.match(validationMessage, /skill_name/i);
  } finally {
    await transport.close();
  }
});

test("/api/mcp rejects a modern method-header mismatch before tool execution", async () => {
  const rawPrisma = prisma as unknown as { skill: { findMany: (...args: unknown[]) => Promise<unknown> } };
  const originalFindMany = rawPrisma.skill.findMany;
  let skillLookupCount = 0;
  rawPrisma.skill.findMany = async () => {
    skillLookupCount += 1;
    return [];
  };

  try {
    const response = await POST(new NextRequest("https://skillos.example/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "MCP-Protocol-Version": MCP_MODERN_PROTOCOL_VERSION,
        "Mcp-Method": "tools/call",
        "Mcp-Name": "get_skill_info",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "modern-header-mismatch",
        method: "tools/call",
        params: {
          name: "list_skills",
          arguments: {},
          _meta: {
            "io.modelcontextprotocol/protocolVersion": MCP_MODERN_PROTOCOL_VERSION,
            "io.modelcontextprotocol/clientInfo": { name: "header-mismatch-test", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    }));

    assert.equal(response.status, 400);
    assert.equal(skillLookupCount, 0, "the method/name mismatch must be rejected before list_skills reaches Prisma");
    const body = await response.json();
    assert.equal(body.id, "modern-header-mismatch");
    assert.ok(body.error, "the MCP client receives a protocol error response");
  } finally {
    rawPrisma.skill.findMany = originalFindMany;
  }
});

test("/api/mcp discovery fails clearly for an unsafe configured public origin", async () => {
  const originalPublicUrl = process.env.NEXT_PUBLIC_URL;
  process.env.NEXT_PUBLIC_URL = "http://skillos.example";

  try {
    const response = await GET(new NextRequest("https://skillos.example/api/mcp"));
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /public application URL is invalid/i);
  } finally {
    if (originalPublicUrl === undefined) delete process.env.NEXT_PUBLIC_URL;
    else process.env.NEXT_PUBLIC_URL = originalPublicUrl;
  }
});

test("/api/mcp executes the read-only system_health tool with the authenticated caller over Streamable HTTP", async () => {
  const originalAuthSecret = process.env.AUTH_SECRET;
  const originalPublicUrl = process.env.NEXT_PUBLIC_URL;
  const secret = "mcp-health-route-test-secret-with-at-least-32-bytes";
  process.env.AUTH_SECRET = secret;
  process.env.NEXT_PUBLIC_URL = "https://skillos.example";

  type TestLookupDelegate = {
    findUnique: (...args: unknown[]) => Promise<unknown>;
    findFirst: (...args: unknown[]) => Promise<unknown>;
  };
  type TestReadDelegate = {
    findMany: (...args: unknown[]) => Promise<unknown>;
    count: (...args: unknown[]) => Promise<unknown>;
  };
  const userDelegate = prisma.user as unknown as TestLookupDelegate;
  const skillDelegate = prisma.skill as unknown as TestReadDelegate;
  const connectorDelegate = prisma.connector as unknown as Pick<TestReadDelegate, "count">;
  const memoryDelegate = prisma.memoryRecord as unknown as Pick<TestReadDelegate, "count">;
  const rawPrisma = prisma as unknown as { $queryRaw: (...args: unknown[]) => Promise<unknown> };
  const originalUserLookup = userDelegate.findFirst;
  const originalSkillFindMany = skillDelegate.findMany;
  const originalSkillCount = skillDelegate.count;
  const originalConnectorCount = connectorDelegate.count;
  const originalMemoryCount = memoryDelegate.count;
  const originalRawQuery = rawPrisma.$queryRaw;
  const oauthUserLookups: Record<string, unknown>[] = [];

  userDelegate.findFirst = async (...args: unknown[]) => {
    oauthUserLookups.push((args[0] as { where: Record<string, unknown> }).where);
    return {
      role: "admin",
      accountStatus: "active",
      platformOwnership: null,
      founderSubscriptionSelection: null,
      subscription: null,
      accessOverrides: [],
    };
  };
  skillDelegate.findMany = async () => [];
  skillDelegate.count = async () => 0;
  connectorDelegate.count = async () => 0;
  memoryDelegate.count = async () => 0;
  rawPrisma.$queryRaw = async () => [];

  const endpoint = new URL("https://skillos.example/api/mcp");
  const oauthToken = await new SignJWT({ role: "admin", scope: "full", client_id: "mcp-health-client", family_id: "mcp-health-family" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("https://skillos.example")
    .setAudience("https://skillos.example/api/mcp")
    .setSubject("health-probe-admin")
    .setJti("mcp-health-jti")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(secret));
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${oauthToken}`,
      },
    },
    fetch: async (input, init) => {
      const request = new NextRequest(input, {
        method: init?.method,
        headers: init?.headers,
        body: init?.body,
        signal: init?.signal ?? undefined,
      });
      return request.method === "GET" ? GET(request) : POST(request);
    },
  });
  const client = new Client({ name: "mcp-health-route-test", version: "1.0.0" }, { capabilities: {} });

  try {
    await client.connect(transport);
    const result = await client.callTool({ name: "system_health", arguments: {} });
    const content = result.content as Array<{ type?: unknown; text?: unknown }> | undefined;
    const report = (content ?? [])
      .filter((block) => block.type === "text" && typeof block.text === "string")
      .map((block) => block.text as string)
      .join("\n");
    assert.notEqual(result.isError, true);
    assert.match(report, /\*\*Authentication:\*\* authenticated \(role: admin,/);
    const oauthUserLookup = oauthUserLookups[0];
    assert.ok(oauthUserLookup);
    assert.deepEqual(
      ((oauthUserLookup.oauthAccessTokenRevocations as { none: { OR: unknown[] } }).none).OR,
      [{ jti: "mcp-health-jti" }, { familyId: "mcp-health-family" }],
    );

    userDelegate.findFirst = async () => null;
    const revokedTokenResponse = await POST(new NextRequest(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${oauthToken}`,
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-03-26",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "revoked-token",
        method: "tools/call",
        params: { name: "activate_skill", arguments: { skill_name: "software_architect" } },
      }),
    }));
    assert.equal(revokedTokenResponse.status, 401);
  } finally {
    await transport.close();
    userDelegate.findFirst = originalUserLookup;
    skillDelegate.findMany = originalSkillFindMany;
    skillDelegate.count = originalSkillCount;
    connectorDelegate.count = originalConnectorCount;
    memoryDelegate.count = originalMemoryCount;
    rawPrisma.$queryRaw = originalRawQuery;
    if (originalAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = originalAuthSecret;
    if (originalPublicUrl === undefined) delete process.env.NEXT_PUBLIC_URL;
    else process.env.NEXT_PUBLIC_URL = originalPublicUrl;
  }
});

test("/api/mcp activates a skill for OAuth read scope when identity scopes are also present", async () => {
  const originalAuthSecret = process.env.AUTH_SECRET;
  const originalPublicUrl = process.env.NEXT_PUBLIC_URL;
  const secret = "mcp-activation-route-test-secret-with-at-least-32-bytes";
  process.env.AUTH_SECRET = secret;
  process.env.NEXT_PUBLIC_URL = "https://skillos.example";

  type TestUserDelegate = { findFirst: (...args: unknown[]) => Promise<unknown> };
  type TestSkillDelegate = { findMany: (...args: unknown[]) => Promise<unknown> };
  type TestMutationDelegate = { create: (...args: unknown[]) => Promise<unknown> };
  type TestMembershipDelegate = { findMany: (...args: unknown[]) => Promise<unknown> };
  type TestTransaction = {
    $queryRaw: (...args: unknown[]) => Promise<unknown>;
    rateLimitUsage: {
      findMany: (...args: unknown[]) => Promise<Array<{ id: string; count: number; skillBreakdown: string }>>;
      create: (...args: unknown[]) => Promise<unknown>;
    };
  };

  const userDelegate = prisma.user as unknown as TestUserDelegate;
  const skillDelegate = prisma.skill as unknown as TestSkillDelegate;
  const activationDelegate = prisma.skillActivation as unknown as TestMutationDelegate;
  const membershipDelegate = prisma.orgMembership as unknown as TestMembershipDelegate;
  const rawPrisma = prisma as unknown as { $transaction: (...args: unknown[]) => Promise<unknown> };
  const originalUserLookup = userDelegate.findFirst;
  const originalSkillLookup = skillDelegate.findMany;
  const originalActivationCreate = activationDelegate.create;
  const originalMembershipLookup = membershipDelegate.findMany;
  const originalTransaction = rawPrisma.$transaction;
  let activationQuotaReserved = false;

  userDelegate.findFirst = async () => ({
    role: "admin",
    accountStatus: "active",
    platformOwnership: { id: "owner-capability" },
    founderSubscriptionSelection: null,
    subscription: null,
    accessOverrides: [],
  });
  skillDelegate.findMany = async () => [];
  activationDelegate.create = async () => ({});
  membershipDelegate.findMany = async () => [];
  rawPrisma.$transaction = async (...args: unknown[]) => {
    const operation = args[0];
    assert.equal(typeof operation, "function");
    const transaction: TestTransaction = {
      $queryRaw: async () => null,
      rateLimitUsage: {
        findMany: async () => [],
        create: async () => {
          activationQuotaReserved = true;
          return {};
        },
      },
    };
    return (operation as (tx: TestTransaction) => Promise<unknown>)(transaction);
  };

  try {
    const endpoint = new URL("https://skillos.example/api/mcp");
    const oauthToken = await new SignJWT({
      role: "platform_owner",
      scope: "openid profile email mcp:read mcp:write mcp:admin",
      client_id: "mcp-activation-client",
      family_id: "mcp-activation-family",
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer("https://skillos.example")
      .setAudience("https://skillos.example/api/mcp")
      .setSubject("activation-owner")
      .setJti("mcp-activation-jti")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode(secret));

    const response = await POST(new NextRequest(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${oauthToken}`,
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-03-26",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "oauth-identity-scope-activation",
        method: "tools/call",
        params: { name: "activate_skill", arguments: { skill_name: "software_architect" } },
      }),
    }));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.notEqual(body.result?.isError, true);
    assert.match(body.result?.content?.[0]?.text ?? "", /Skill Activated:.*Software Architect/i);
    assert.equal(activationQuotaReserved, true);
  } finally {
    userDelegate.findFirst = originalUserLookup;
    skillDelegate.findMany = originalSkillLookup;
    activationDelegate.create = originalActivationCreate;
    membershipDelegate.findMany = originalMembershipLookup;
    rawPrisma.$transaction = originalTransaction;
    if (originalAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = originalAuthSecret;
    if (originalPublicUrl === undefined) delete process.env.NEXT_PUBLIC_URL;
    else process.env.NEXT_PUBLIC_URL = originalPublicUrl;
  }
});

test("/api/mcp activates a skill for a platform-owner API key from a remote MCP origin", async () => {
  const rawApiKey = "sk_test_mcp_activation_permission_scopes_20261024";
  const apiKeyHash = createHash("sha256").update(rawApiKey).digest("hex");

  type TestApiKeyDelegate = {
    findUnique: (...args: unknown[]) => Promise<unknown>;
    update: (...args: unknown[]) => Promise<unknown>;
  };
  type TestSkillDelegate = { findMany: (...args: unknown[]) => Promise<unknown> };
  type TestTransaction = {
    $queryRaw: (...args: unknown[]) => Promise<unknown>;
    rateLimitUsage: {
      findMany: (...args: unknown[]) => Promise<Array<{ id: string; count: number; skillBreakdown: string }>>;
      create: (...args: unknown[]) => Promise<unknown>;
    };
  };

  const apiKeyDelegate = prisma.apiKey as unknown as TestApiKeyDelegate;
  const skillDelegate = prisma.skill as unknown as TestSkillDelegate;
  const rawPrisma = prisma as unknown as { $transaction: (...args: unknown[]) => Promise<unknown> };
  const originalApiKeyLookup = apiKeyDelegate.findUnique;
  const originalApiKeyUpdate = apiKeyDelegate.update;
  const originalSkillLookup = skillDelegate.findMany;
  const originalTransaction = rawPrisma.$transaction;
  let activationQuotaReserved = false;

  apiKeyDelegate.findUnique = async (...args: unknown[]) => {
    const query = args[0] as { where?: { keyHash?: string } };
    assert.equal(query.where?.keyHash, apiKeyHash);
    return {
      id: "mcp-activation-test-key",
      keyHash: apiKeyHash,
      userId: "activation-owner",
      scope: "read,write,admin",
      revokedAt: null,
      expiresAt: null,
      user: {
        id: "activation-owner",
        role: "user",
        accountStatus: "active",
        platformOwnership: { id: "owner-capability" },
        founderSubscriptionSelection: null,
        subscription: null,
        accessOverrides: [],
        orgMemberships: [],
      },
    };
  };
  apiKeyDelegate.update = async () => ({});
  skillDelegate.findMany = async () => [];
  rawPrisma.$transaction = async (...args: unknown[]) => {
    const operation = args[0];
    assert.equal(typeof operation, "function");
    const transaction: TestTransaction = {
      $queryRaw: async () => null,
      rateLimitUsage: {
        findMany: async () => [],
        create: async () => {
          activationQuotaReserved = true;
          return {};
        },
      },
    };
    return (operation as (tx: TestTransaction) => Promise<unknown>)(transaction);
  };

  try {
    const response = await POST(new NextRequest("https://skillos.example/api/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${rawApiKey}`,
        Origin: "https://chatgpt.com",
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-03-26",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "api-key-permission-scope-activation",
        method: "tools/call",
        params: { name: "activate_skill", arguments: { skill_name: "codebase_audit_before_build" } },
      }),
    }));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://chatgpt.com");
    assert.equal(response.headers.get("access-control-allow-credentials"), null);
    assert.notEqual(body.result?.isError, true);
    assert.match(body.result?.content?.[0]?.text ?? "", /Skill Activated:.*Codebase Audit Before Build/i);
    assert.equal(activationQuotaReserved, true);
  } finally {
    apiKeyDelegate.findUnique = originalApiKeyLookup;
    apiKeyDelegate.update = originalApiKeyUpdate;
    skillDelegate.findMany = originalSkillLookup;
    rawPrisma.$transaction = originalTransaction;
  }
});

test("/api/mcp rejects a remote Origin without an explicit Bearer credential", async () => {
  const response = await POST(new NextRequest("https://skillos.example/api/mcp", {
    method: "POST",
    headers: {
      Origin: "https://chatgpt.com",
      "Content-Type": "application/json",
      "MCP-Protocol-Version": "2025-03-26",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "remote-origin-without-bearer",
      method: "tools/call",
      params: { name: "activate_skill", arguments: { skill_name: "codebase_audit_before_build" } },
    }),
  }));

  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.match((await response.json()).error.message, /Origin is not allowed/i);
});

test("/api/mcp does not downgrade an invalid remote Bearer credential into a session request", async () => {
  const response = await POST(new NextRequest("https://skillos.example/api/mcp", {
    method: "POST",
    headers: {
      Authorization: "Bearer invalid-remote-mcp-credential",
      Origin: "https://chatgpt.com",
      "Content-Type": "application/json",
      "MCP-Protocol-Version": "2025-03-26",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "invalid-remote-bearer",
      method: "tools/call",
      params: { name: "activate_skill", arguments: { skill_name: "codebase_audit_before_build" } },
    }),
  }));
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://chatgpt.com");
  assert.equal(response.headers.get("access-control-allow-credentials"), null);
  assert.equal(body.result?.error?.code, "AUTH_REQUIRED");
});

test("workflow authorization rejects another tenant and skills outside the workflow", async () => {
  const originalAuthSecret = process.env.AUTH_SECRET;
  const originalPublicUrl = process.env.NEXT_PUBLIC_URL;
  const originalNextAuthSecret = process.env.NEXTAUTH_SECRET;
  process.env.AUTH_SECRET = "workflow-mcp-route-test-secret-with-at-least-32-bytes";
  process.env.NEXT_PUBLIC_URL = "https://skillos.example";

  type TestLookupDelegate = { findUnique: (...args: unknown[]) => Promise<unknown> };
  const workflowRunDelegate = prisma.workflowRun as unknown as TestLookupDelegate;
  const userDelegate = prisma.user as unknown as TestLookupDelegate;
  const originalRunLookup = workflowRunDelegate.findUnique;
  const originalUserLookup = userDelegate.findUnique;
  let workflowOwnerId = "owner-a";
  let userLookupCount = 0;
  workflowRunDelegate.findUnique = async (..._args: unknown[]) => ({
    status: "running",
    workflow: { id: "workflow-a", userId: workflowOwnerId, orgId: null, status: "ready" },
  });
  userDelegate.findUnique = async (..._args: unknown[]) => {
    userLookupCount += 1;
    return {
      role: "user",
      accountStatus: "active",
      platformOwnership: null,
      founderSubscriptionSelection: null,
      subscription: null,
      accessOverrides: [],
    };
  };

  try {
    const { createWorkflowMcpToken } = await import("../../../lib/workflow-mcp-auth");
    const token = await createWorkflowMcpToken({
      userId: "owner-a",
      orgId: null,
      workflowId: "workflow-a",
      runId: "run-a",
      allowedSkillNames: ["software_architect"],
    });

    const callTool = async (name: string, arguments_: Record<string, unknown>) => POST(new NextRequest("https://skillos.example/api/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-03-26",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "workflow-auth-test",
        method: "tools/call",
        params: { name, arguments: arguments_ },
      }),
    }));

    const unrelatedToolResponse = await callTool("workflow_list", {});
    const unrelatedToolBody = await unrelatedToolResponse.json();
    assert.equal(unrelatedToolResponse.status, 200);
    assert.match(unrelatedToolBody.error.message, /permits only activation/i);

    const unrelatedSkillResponse = await callTool("activate_skill", { skill_name: "admin_publish" });
    const unrelatedSkillBody = await unrelatedSkillResponse.json();
    assert.equal(unrelatedSkillResponse.status, 200);
    assert.match(unrelatedSkillBody.error.message, /skill in the active workflow/i);

    workflowOwnerId = "owner-b";
    const crossTenantResponse = await callTool("activate_skill", { skill_name: "software_architect" });
    const crossTenantBody = await crossTenantResponse.json();
    assert.equal(crossTenantResponse.status, 401);
    assert.equal(crossTenantBody.result.isError, true);
    assert.equal(crossTenantBody.result.error.code, "AUTH_REQUIRED");
  } finally {
    workflowRunDelegate.findUnique = originalRunLookup;
    userDelegate.findUnique = originalUserLookup;
    if (originalAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = originalAuthSecret;
    if (originalNextAuthSecret === undefined) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = originalNextAuthSecret;
    if (originalPublicUrl === undefined) delete process.env.NEXT_PUBLIC_URL;
    else process.env.NEXT_PUBLIC_URL = originalPublicUrl;
  }

  assert.ok(userLookupCount >= 1);
});
