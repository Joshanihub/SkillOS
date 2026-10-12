import test, { describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import {
  EgressPolicyBoundary,
  SecurityEgressViolationError,
} from "./egress-policy-boundary";
import {
  InferenceRouter,
  type InferenceRoutingContext,
} from "../inference-router";
import {
  AnthropicAdapter,
  OpenAIAdapter,
  GeminiAdapter,
  MistralAdapter,
  OpenRouterAdapter,
  ResilientFallbackAdapter,
} from "../adapters";

interface NetworkAttempt {
  protocol: string;
  host: string;
  path?: string;
  method?: string;
}

const FRONTIER_HOSTS = new Set([
  "api.anthropic.com",
  "api.openai.com",
  "generativelanguage.googleapis.com",
  "api.mistral.ai",
  "openrouter.ai",
]);

describe("End-to-End Physical Network Egress Audit (P0 Production Evidence)", () => {
  const originalFetch = globalThis.fetch;
  const originalHttpRequest = http.request;
  const originalHttpsRequest = https.request;
  const originalSocketConnect = net.Socket.prototype.connect;

  const physicalNetworkAttempts: NetworkAttempt[] = [];

  beforeEach(() => {
    physicalNetworkAttempts.length = 0;

    // 1. Physical Spy: global fetch
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      let urlStr: string;
      if (typeof input === "string") urlStr = input;
      else if (input instanceof URL) urlStr = input.toString();
      else urlStr = input.url;

      try {
        const parsed = new URL(urlStr);
        physicalNetworkAttempts.push({
          protocol: parsed.protocol,
          host: parsed.host,
          path: parsed.pathname,
          method: init?.method || "GET",
        });
      } catch {
        physicalNetworkAttempts.push({
          protocol: "unknown:",
          host: String(input),
          method: init?.method || "GET",
        });
      }

      // For test isolation, we fail network calls with a network error
      throw new Error(`[NETWORK_BLOCKED_BY_SPY] Attempted physical network call to: ${urlStr}`);
    };

    // 2. Physical Spy: http.request & https.request
    const createHttpSpy = (protocol: string) => {
      return function (this: unknown, ...args: unknown[]) {
        let host = "unknown";
        let path = "/";
        const first = args[0];
        if (typeof first === "string") {
          try {
            const u = new URL(first);
            host = u.host;
            path = u.pathname;
          } catch {
            host = first;
          }
        } else if (first && typeof first === "object") {
          const opts = first as http.RequestOptions;
          host = String(opts.host || opts.hostname || "unknown");
          path = String(opts.path || "/");
        }

        physicalNetworkAttempts.push({
          protocol,
          host,
          path,
        });

        const req = new http.ClientRequest({ host: "127.0.0.1", port: 80 });
        process.nextTick(() => {
          req.emit("error", new Error(`[NETWORK_BLOCKED_BY_SPY] Attempted ${protocol} to: ${host}`));
        });
        return req;
      } as typeof http.request;
    };

    http.request = createHttpSpy("http:");
    https.request = createHttpSpy("https:");

    // 3. Physical Spy: raw net.Socket.connect
    net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
      let host = "unknown";
      if (typeof args[0] === "number" && typeof args[1] === "string") {
        host = args[1];
      } else if (args[0] && typeof args[0] === "object") {
        host = String((args[0] as { host?: string }).host || "unknown");
      }
      physicalNetworkAttempts.push({
        protocol: "raw_tcp:",
        host,
      });
      process.nextTick(() => {
        this.emit("error", new Error(`[SOCKET_BLOCKED_BY_SPY] Raw TCP attempt to: ${host}`));
      });
      return this;
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    http.request = originalHttpRequest;
    https.request = originalHttpsRequest;
    net.Socket.prototype.connect = originalSocketConnect;
  });

  function getFrontierAttempts(): NetworkAttempt[] {
    return physicalNetworkAttempts.filter((a) =>
      FRONTIER_HOSTS.has(a.host.toLowerCase()) ||
      Array.from(FRONTIER_HOSTS).some((fh) => a.host.toLowerCase().includes(fh))
    );
  }

  test("P0 Proof: InferenceRouter executing restricted input produces EXACTLY 0 outbound frontier requests", async () => {
    const ctx: InferenceRoutingContext = {
      task: "Classified enterprise audit",
      documentSensitivity: "restricted",
      clientCapabilities: { hasWebGPU: true },
    };

    const result = await InferenceRouter.routeAndExecute(
      ctx,
      "CLASSIFIED LEDGER: Transfer $50M to Sovereign Account #48291"
    );

    // Verify routing and execution succeeded in local/deterministic trust boundary
    assert.ok(result.mode === "LOCAL_WEBGPU" || result.mode === "DETERMINISTIC");
    assert.equal(result.privacyEgressBlocked, false);

    // PHYSICAL NETWORK PROOF: Zero frontier cloud attempts
    const frontierCalls = getFrontierAttempts();
    assert.equal(
      frontierCalls.length,
      0,
      `PHYSICAL NETWORK LEAK! Found ${frontierCalls.length} outbound calls to frontier endpoints: ${JSON.stringify(frontierCalls)}`
    );
  });

  test("P0 Proof: Direct invocation of all 5 frontier adapters on restricted payload produces EXACTLY 0 outbound requests", async () => {
    const adapters = [
      new AnthropicAdapter("claude-sonnet-5", "mock-key"),
      new OpenAIAdapter("gpt-5.4", "mock-key"),
      new GeminiAdapter("gemini-3.5-flash-lite", "mock-key"),
      new MistralAdapter("mistral-large", "mock-key"),
      new OpenRouterAdapter("claude-sonnet-5", "mock-key"),
    ];

    for (const adapter of adapters) {
      await assert.rejects(
        async () => {
          await adapter.execute({
            messages: [{ role: "user", content: "RESTRICTED DOCUMENT: Customer PII & SSNs" }],
            metadata: { classification: "restricted" },
          });
        },
        (err: unknown) => {
          assert.ok(err instanceof SecurityEgressViolationError);
          return true;
        }
      );
    }

    // PHYSICAL NETWORK PROOF: Zero socket/HTTP calls to frontier endpoints
    const frontierCalls = getFrontierAttempts();
    assert.equal(
      frontierCalls.length,
      0,
      `PHYSICAL NETWORK LEAK! Adapters initiated outbound connections despite restricted document: ${JSON.stringify(frontierCalls)}`
    );
  });

  test("P0 Proof: ResilientFallbackAdapter failover chain produces EXACTLY 0 outbound requests on restricted input", async () => {
    const primary = new AnthropicAdapter("claude-sonnet-5", "mock-key");
    const secondary = new OpenAIAdapter("gpt-5.4", "mock-key");
    const tertiary = new GeminiAdapter("gemini-3.5-flash-lite", "mock-key");

    const fallbackChain = new ResilientFallbackAdapter([primary, secondary, tertiary]);

    await assert.rejects(
      async () => {
        await fallbackChain.execute({
          messages: [{ role: "user", content: "RESTRICTED WEAPONS CONTRACT SPECIFICATION" }],
          metadata: { classification: "restricted" },
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof SecurityEgressViolationError);
        return true;
      }
    );

    // PHYSICAL NETWORK PROOF: Zero failover socket attempts
    const frontierCalls = getFrontierAttempts();
    assert.equal(
      frontierCalls.length,
      0,
      `PHYSICAL NETWORK LEAK! Fallback chain attempted network calls on restricted document: ${JSON.stringify(frontierCalls)}`
    );
  });

  test("P0 Proof: Unclassified data (absence of metadata) targeting remote cloud produces EXACTLY 0 outbound requests", async () => {
    const adapter = new AnthropicAdapter("claude-sonnet-5", "mock-key");

    await assert.rejects(
      async () => {
        // Strip metadata completely
        await adapter.execute({
          messages: [{ role: "user", content: "Unclassified organizational memorandum" }],
          metadata: { classification: undefined },
        });
      },
      (err: unknown) => {
        assert.ok(err instanceof SecurityEgressViolationError);
        assert.ok(err.message.includes("Absence of security metadata"));
        return true;
      }
    );

    const frontierCalls = getFrontierAttempts();
    assert.equal(frontierCalls.length, 0);
  });

  test("P0 Proof: Approved Enterprise Private VPC routes ONLY to sovereign destination and NEVER to frontier cloud", async () => {
    const ctx: InferenceRoutingContext = {
      task: "Process internal banking ledger",
      documentSensitivity: "restricted",
      enterprisePolicy: {
        forbidExternalEgress: true,
        privateEndpointUrl: "https://secure-vpc.internal.bank/v1",
      },
    };

    const result = await InferenceRouter.routeAndExecute(ctx, "Internal financial settlement");
    assert.equal(result.mode, "ENTERPRISE_PRIVATE");

    // PHYSICAL NETWORK PROOF: Zero frontier cloud attempts
    const frontierCalls = getFrontierAttempts();
    assert.equal(frontierCalls.length, 0, "Enterprise Private leaked to public frontier cloud!");
  });

  test("P0 Proof: No Implicit Trust Expansion enforces that downstream hops cannot downgrade classification", () => {
    // Upstream has restricted context
    const upstream = "restricted" as const;

    // Downstream worker attempts to claim "public" to send to cloud
    assert.throws(
      () => {
        EgressPolicyBoundary.verifyHopTransition(upstream, "public");
      },
      (err: unknown) => {
        assert.ok(err instanceof SecurityEgressViolationError);
        assert.ok(err.message.includes("IMPLICIT TRUST EXPANSION FORBIDDEN"));
        return true;
      }
    );

    // Downstream worker preserves or escalates: permitted
    assert.doesNotThrow(() => {
      EgressPolicyBoundary.verifyHopTransition("internal", "restricted");
      EgressPolicyBoundary.verifyHopTransition("restricted", "restricted");
    });
  });
});
