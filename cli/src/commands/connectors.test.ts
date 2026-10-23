import assert from "node:assert/strict";
import test from "node:test";

import { connectorsCommand, fetchLiveConnectors } from "./connectors";

function catalog(connectionStatus?: string): Response {
  return new Response(JSON.stringify({
    status: "ok",
    count: 1,
    connectors: [{ slug: "github", name: "GitHub", category: "Developer Tools", description: "Repository access", authType: "api_key", connectionStatus }],
  }), { status: 200 });
}

test("uses the live catalog and reports unknown account state without an authenticated owner", async () => {
  const messages: string[] = [];
  const connectors = await fetchLiveConnectors({
    apiUrl: "https://skillos.example",
    fetcher: async () => catalog(undefined),
  });
  await connectorsCommand("list", undefined, {
    apiUrl: "https://skillos.example",
    fetcher: async () => catalog(undefined),
    log: (message) => messages.push(message),
    error: (message) => messages.push(message),
  });

  assert.equal(connectors.length, 1);
  assert.equal(connectors[0].status, "unknown");
  assert.ok(messages.some((message) => /connection state is unknown/i.test(message)));
  assert.ok(messages.some((message) => /live platform catalog/i.test(message)));
});

test("uses owner-scoped API-key status when the platform provides it", async () => {
  let authorization = "";
  const connectors = await fetchLiveConnectors({
    apiUrl: "https://skillos.example",
    apiKey: "sk-os-test",
    fetcher: async (_input, init) => {
      authorization = new Headers(init?.headers).get("authorization") ?? "";
      return catalog("connected");
    },
  });

  assert.equal(authorization, "Bearer sk-os-test");
  assert.equal(connectors[0].status, "connected");
});

test("connect prints the dashboard handoff without claiming a credential was saved", async () => {
  const messages: string[] = [];
  await connectorsCommand("connect", "github", {
    apiUrl: "https://skillos.example",
    fetcher: async () => catalog("not_connected"),
    log: (message) => messages.push(message),
    error: (message) => messages.push(message),
  });

  assert.ok(messages.some((message) => message.includes("/dashboard/connectors?connector=github")));
  assert.ok(messages.some((message) => /has not stored or tested a credential/i.test(message)));
  assert.equal(messages.some((message) => /credentials are encrypted and available/i.test(message)), false);
});

test("disconnect calls the owner API and reports the durable revoked state", async () => {
  const messages: string[] = [];
  let requestMethod = "";
  await connectorsCommand("disconnect", "github", {
    apiUrl: "https://skillos.example",
    apiKey: "sk-os-full",
    fetcher: async (_input, init) => {
      requestMethod = init?.method ?? "";
      return new Response(JSON.stringify({ disconnected: true }), { status: 200 });
    },
    log: (message) => messages.push(message),
    error: (message) => messages.push(message),
  });

  assert.equal(requestMethod, "DELETE");
  assert.ok(messages.some((message) => /access.*revoked/i.test(message)));
  assert.ok(messages.some((message) => /encrypted record remains/i.test(message)));
});

test("connector tests distinguish provider checks from format-only validation", async () => {
  const providerMessages: string[] = [];
  let requestUrl = "";
  await connectorsCommand("test", "github", {
    apiUrl: "https://skillos.example",
    apiKey: "sk-os-full",
    fetcher: async (input) => {
      requestUrl = String(input);
      return new Response(JSON.stringify({ success: true, verificationLevel: "provider_verified", message: "GitHub accepted the credential." }), { status: 200 });
    },
    log: (message) => providerMessages.push(message),
    error: (message) => providerMessages.push(message),
  });
  assert.match(requestUrl, /\/api\/connectors\/github\/test$/);
  assert.ok(providerMessages.some((message) => /provider credential check succeeded/i.test(message)));

  const formatMessages: string[] = [];
  await connectorsCommand("test", "custom-provider", {
    apiUrl: "https://skillos.example",
    apiKey: "sk-os-full",
    fetcher: async () => new Response(JSON.stringify({ success: true, verificationLevel: "format_validated", message: "Basic format passed." }), { status: 200 }),
    log: (message) => formatMessages.push(message),
    error: (message) => formatMessages.push(message),
  });
  assert.ok(formatMessages.some((message) => /no provider connectivity check ran/i.test(message)));
  assert.equal(formatMessages.some((message) => /connection verified/i.test(message)), false);
});

test("network and provider failures never become local probe successes", async () => {
  const originalExitCode = process.exitCode;
  const messages: string[] = [];
  try {
    await connectorsCommand("test", "github", {
      apiUrl: "https://skillos.example",
      apiKey: "sk-os-full",
      fetcher: async () => { throw new Error("network details"); },
      log: (message) => messages.push(message),
      error: (message) => messages.push(message),
    });

    assert.equal(process.exitCode, 1);
    assert.ok(messages.some((message) => /no local probe or simulated success/i.test(message)));
    assert.equal(messages.some((message) => /probe succeeded/i.test(message)), false);
  } finally {
    process.exitCode = originalExitCode;
  }
});
