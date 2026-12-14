import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getMcpRuntimeDegradedService,
  MCP_HEALTH_MAX_ENDPOINT_RESPONSE_BYTES,
  MCP_HEALTH_MAX_TOOL_RESPONSE_BYTES,
  MCP_HEALTH_REACHABILITY_TIMEOUT_MS,
  MCP_HEALTH_TOOL_TIMEOUT_MS,
  probeMcpRuntimeDetailed,
  probeMcpRuntime,
} from "./mcp-health-probe";

const MCP_URL = "https://skillos.example/api/mcp";
const AUTHENTICATED_REPORT = [
  "# SkillOS Platform Health",
  "- **Authentication:** authenticated (role: platform_owner, plan: enterprise); each tool remains subject to its own authorization policy",
].join("\n");

function createMcpProtocolFetcher(report: string, options: {
  isToolError?: boolean;
  origin?: string;
  oversizedToolResponse?: boolean;
  onOversizedToolResponseCancelled?: () => void;
} = {}) {
  const observedCookies: string[] = [];
  const methods: string[] = [];
  const expectedOrigin = options.origin ?? "https://skillos.example";

  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    assert.equal(url.origin, expectedOrigin);

    if (request.method === "GET") {
      return Response.json({ status: "ok", transport: "stateless-streamable-http" });
    }

    const cookie = request.headers.get("cookie");
    if (cookie) observedCookies.push(cookie);
    const body = await request.json() as { id?: string | number; method?: string };
    methods.push(body.method ?? "");

    if (body.method === "initialize") {
      return Response.json({
        jsonrpc: "2.0",
        id: body.id,
        result: {
          protocolVersion: "2025-03-26",
          capabilities: { tools: {} },
          serverInfo: { name: "test-mcp", version: "1.0.0" },
        },
      });
    }

    if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
    if (body.method === "tools/call") {
      if (options.oversizedToolResponse) {
        const oversizedBody = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("x".repeat(MCP_HEALTH_MAX_TOOL_RESPONSE_BYTES + 1)));
          },
          cancel() {
            options.onOversizedToolResponseCancelled?.();
          },
        }, { highWaterMark: 0 });
        return new Response(oversizedBody, { headers: { "Content-Type": "application/json" } });
      }
      return Response.json({
        jsonrpc: "2.0",
        id: body.id,
        result: { content: [{ type: "text", text: report }], isError: options.isToolError ?? false },
      });
    }

    return Response.json({ jsonrpc: "2.0", id: body.id, error: { code: -32601, message: "unknown method" } }, { status: 400 });
  };

  return { fetcher, observedCookies, methods };
}

test("MCP health probe executes an authenticated read-only tool through Streamable HTTP", async () => {
  const mock = createMcpProtocolFetcher(AUTHENTICATED_REPORT);
  const status = await probeMcpRuntime({
    mcpServerUrl: MCP_URL,
    publicBaseUrl: "https://skillos.example",
    requestOrigin: "https://skillos.example",
    cookie: "session=opaque-session-value",
    fetcher: mock.fetcher,
  });

  assert.equal(status, "authenticated_tool_execution_verified");
  assert.deepEqual(mock.methods, ["initialize", "notifications/initialized", "tools/call"]);
  assert.ok(mock.observedCookies.length >= 2);
  assert.ok(mock.observedCookies.every((cookie) => cookie === "session=opaque-session-value"));
});

test("MCP health uses a short reachability budget and a longer authenticated-tool budget", () => {
  assert.equal(MCP_HEALTH_REACHABILITY_TIMEOUT_MS, 6_000);
  assert.equal(MCP_HEALTH_TOOL_TIMEOUT_MS, 15_000);
  assert.ok(MCP_HEALTH_TOOL_TIMEOUT_MS > MCP_HEALTH_REACHABILITY_TIMEOUT_MS);
});

test("production MCP health ignores a legacy SSE URL and verifies the same-origin route", async () => {
  const mock = createMcpProtocolFetcher(AUTHENTICATED_REPORT);
  const observedUrls: string[] = [];
  const status = await probeMcpRuntime({
    mcpServerUrl: "https://legacy-runtime.example/sse",
    publicBaseUrl: "https://skillos.example",
    requestOrigin: "https://skillos.example",
    cookie: "session=opaque-session-value",
    useSameOriginDefault: true,
    fetcher: async (input, init) => {
      observedUrls.push(input instanceof Request ? input.url : String(input));
      return mock.fetcher(input, init);
    },
  });

  assert.equal(status, "authenticated_tool_execution_verified");
  assert.ok(observedUrls.length >= 3);
  assert.ok(observedUrls.every((url) => url === MCP_URL));
});

test("MCP health probe permits same-port loopback host aliases in local development", async () => {
  const mock = createMcpProtocolFetcher(AUTHENTICATED_REPORT, { origin: "http://127.0.0.1:3000" });
  const status = await probeMcpRuntime({
    mcpServerUrl: "http://127.0.0.1:3000/api/mcp",
    publicBaseUrl: "http://localhost:3000",
    requestOrigin: "http://localhost:3000",
    cookie: "session=local-session",
    fetcher: mock.fetcher,
  });

  assert.equal(status, "authenticated_tool_execution_verified");
  assert.ok(mock.observedCookies.every((cookie) => cookie === "session=local-session"));
});

test("MCP health probe distinguishes reachable transport from an unauthenticated tool call", async () => {
  const mock = createMcpProtocolFetcher("- **Authentication:** not authenticated; authenticated tools remain unavailable");
  const status = await probeMcpRuntime({
    mcpServerUrl: MCP_URL,
    publicBaseUrl: "https://skillos.example",
    requestOrigin: "https://skillos.example",
    cookie: "session=expired-session",
    fetcher: mock.fetcher,
  });

  assert.equal(status, "authentication_failed");
  assert.ok(mock.observedCookies.length > 0);
});

test("MCP health probe does not forward a session cookie across origins", async () => {
  const mock = createMcpProtocolFetcher(AUTHENTICATED_REPORT);
  const status = await probeMcpRuntime({
    mcpServerUrl: MCP_URL,
    publicBaseUrl: "https://skillos.example",
    requestOrigin: "https://preview.example",
    cookie: "session=must-not-leave-preview-origin",
    fetcher: mock.fetcher,
  });

  assert.equal(status, "authenticated_tool_execution_unverified");
  assert.deepEqual(mock.methods, []);
  assert.deepEqual(mock.observedCookies, []);
});

test("MCP health probe reports unavailable configuration and transport", async () => {
  let fetchCount = 0;
  const fetcher: typeof fetch = async () => {
    fetchCount += 1;
    return Response.json({ status: "down" });
  };

  assert.equal(await probeMcpRuntime({}), "not_configured");
  assert.equal(await probeMcpRuntime({ mcpServerUrl: "https://other.example/api/mcp", fetcher }), "unavailable");
  assert.equal(await probeMcpRuntime({ mcpServerUrl: MCP_URL, publicBaseUrl: "https://skillos.example", fetcher }), "unavailable");
  assert.equal(fetchCount, 1);
});

test("MCP health diagnostics identify configuration, reachability, and transport failure stages", async () => {
  assert.deepEqual(await probeMcpRuntimeDetailed({}), {
    status: "not_configured",
    failureReason: "configuration_missing",
  });

  assert.deepEqual(await probeMcpRuntimeDetailed({
    mcpServerUrl: "https://other.example/api/mcp",
    publicBaseUrl: "https://skillos.example",
  }), {
    status: "unavailable",
    failureReason: "invalid_configuration",
  });

  assert.deepEqual(await probeMcpRuntimeDetailed({
    mcpServerUrl: MCP_URL,
    publicBaseUrl: "https://skillos.example",
    fetcher: async () => { throw new TypeError("network failure with sensitive details"); },
  }), {
    status: "unavailable",
    failureReason: "endpoint_unavailable",
  });

  assert.deepEqual(await probeMcpRuntimeDetailed({
    mcpServerUrl: MCP_URL,
    publicBaseUrl: "https://skillos.example",
    fetcher: async () => Response.json({ status: "ok", transport: "sse" }),
  }), {
    status: "unavailable",
    failureReason: "transport_mismatch",
  });

  assert.deepEqual(await probeMcpRuntimeDetailed({
    mcpServerUrl: MCP_URL,
    publicBaseUrl: "https://skillos.example",
    requestOrigin: "https://skillos.example",
    fetcher: async () => Response.json({ status: "ok", transport: "stateless-streamable-http" }),
  }), {
    status: "authenticated_tool_execution_unverified",
    failureReason: "session_unavailable",
  });
});

test("MCP reachability probe cancels an oversized streaming response at its byte limit", async () => {
  let pulls = 0;
  let cancelled = false;
  const fetcher: typeof fetch = async () => new Response(new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls += 1;
      controller.enqueue(new Uint8Array(MCP_HEALTH_MAX_ENDPOINT_RESPONSE_BYTES));
    },
    cancel() {
      cancelled = true;
    },
  }, { highWaterMark: 0 }));

  const status = await probeMcpRuntime({
    mcpServerUrl: MCP_URL,
    publicBaseUrl: "https://skillos.example",
    fetcher,
  });

  assert.equal(status, "unavailable");
  assert.ok(pulls <= 2, `expected the stream to stop at the cap, read ${pulls} chunks`);
  assert.equal(cancelled, true);
});

test("MCP health probe distinguishes tool failure from successful authentication", async () => {
  const mock = createMcpProtocolFetcher(AUTHENTICATED_REPORT, { isToolError: true });
  const status = await probeMcpRuntime({
    mcpServerUrl: MCP_URL,
    publicBaseUrl: "https://skillos.example",
    requestOrigin: "https://skillos.example",
    cookie: "session=valid-session",
    fetcher: mock.fetcher,
  });

  assert.equal(status, "tool_execution_failed");
});

test("MCP health probe fails closed and cancels oversized system-health tool responses", async () => {
  let toolResponseCancelled = false;
  const mock = createMcpProtocolFetcher(AUTHENTICATED_REPORT, {
    oversizedToolResponse: true,
    onOversizedToolResponseCancelled: () => { toolResponseCancelled = true; },
  });

  const status = await probeMcpRuntime({
    mcpServerUrl: MCP_URL,
    publicBaseUrl: "https://skillos.example",
    requestOrigin: "https://skillos.example",
    cookie: "session=bounded-response-test",
    fetcher: mock.fetcher,
  });

  assert.equal(status, "tool_execution_failed");
  assert.equal(toolResponseCancelled, true);
});

test("MCP health degrades only the state that failed or remains unverified", () => {
  assert.equal(getMcpRuntimeDegradedService("authenticated_tool_execution_verified"), null);
  assert.equal(getMcpRuntimeDegradedService("authenticated_tool_execution_unverified"), "mcp-runtime-auth-unverified");
  assert.equal(getMcpRuntimeDegradedService("authentication_failed"), "mcp-runtime-auth-failed");
  assert.equal(getMcpRuntimeDegradedService("tool_execution_failed"), "mcp-runtime-tool-failed");
  assert.equal(getMcpRuntimeDegradedService("unavailable"), "mcp-runtime");
  assert.equal(getMcpRuntimeDegradedService("not_configured"), "mcp-runtime");
});
