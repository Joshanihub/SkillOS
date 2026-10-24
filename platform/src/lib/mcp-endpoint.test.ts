import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveMcpEndpoint } from "./mcp-endpoint";

test("development resolves only a configured same-origin MCP endpoint", () => {
  const resolved = resolveMcpEndpoint({
    configuredUrl: "https://skillos.example/api/mcp/",
    publicBaseUrl: "https://skillos.example",
  });

  assert.equal(resolved.ok, true);
  if (resolved.ok) {
    assert.equal(resolved.endpoint.href, "https://skillos.example/api/mcp");
    assert.equal(resolved.source, "configured");
    assert.equal(resolved.ignoredConfiguredUrl, false);
  }
});

test("development rejects missing or untrusted MCP endpoint configuration", () => {
  assert.deepEqual(resolveMcpEndpoint({ publicBaseUrl: "https://skillos.example" }), {
    ok: false,
    reason: "configuration_missing",
  });
  assert.deepEqual(resolveMcpEndpoint({
    configuredUrl: "https://runtime.example/sse",
    publicBaseUrl: "https://skillos.example",
  }), {
    ok: false,
    reason: "invalid_configuration",
  });
});

test("production derives the same-origin MCP endpoint and identifies stale config", () => {
  const resolved = resolveMcpEndpoint({
    configuredUrl: "https://legacy-runtime.example/sse",
    publicBaseUrl: "https://skillos.example",
    useSameOriginDefault: true,
  });

  assert.equal(resolved.ok, true);
  if (resolved.ok) {
    assert.equal(resolved.endpoint.href, "https://skillos.example/api/mcp");
    assert.equal(resolved.source, "same_origin_default");
    assert.equal(resolved.ignoredConfiguredUrl, true);
  }
});

test("production uses the canonical same-origin endpoint when NEXT_PUBLIC_URL is blank", () => {
  const resolved = resolveMcpEndpoint({
    configuredUrl: "",
    publicBaseUrl: "   ",
    useSameOriginDefault: true,
  });

  assert.equal(resolved.ok, true);
  if (resolved.ok) {
    assert.equal(resolved.endpoint.href, "https://founderskillos.xyz/api/mcp");
    assert.equal(resolved.source, "same_origin_default");
  }
});

test("production rejects an unsafe application origin instead of falling back", () => {
  assert.deepEqual(resolveMcpEndpoint({
    configuredUrl: "https://legacy-runtime.example/sse",
    publicBaseUrl: "http://skillos.example",
    useSameOriginDefault: true,
  }), {
    ok: false,
    reason: "invalid_configuration",
  });
});
