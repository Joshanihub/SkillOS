import assert from "node:assert/strict";
import test from "node:test";
import { parsePublicConnectorCatalogResponse } from "./public-connector-catalog";

test("normalizes live connector metadata and omits identifiers and timestamps", () => {
  const connectors = parsePublicConnectorCatalogResponse({
    status: "ok",
    count: 1,
    connectors: [{
      id: "database-id",
      slug: "github",
      name: "GitHub",
      description: "Repository integration",
      category: "Developer Tools",
      authType: "api_key",
      status: "active",
      region: "global",
      oauthScopes: "repo",
      connectionStatus: "connected",
      connectedAt: "2026-01-01T00:00:00.000Z",
      encryptedConfig: "must not be exposed",
    }],
  });

  assert.deepEqual(connectors, [{
    slug: "github",
    name: "GitHub",
    description: "Repository integration",
    category: "Developer Tools",
    authType: "api_key",
    status: "active",
    region: "global",
    oauthScopes: "repo",
    connectionStatus: "connected",
  }]);
});

test("keeps an empty live connector catalog empty", () => {
  assert.deepEqual(
    parsePublicConnectorCatalogResponse({ status: "ok", count: 0, connectors: [] }),
    [],
  );
});

test("rejects inconsistent counts and unknown connection states", () => {
  assert.throws(
    () => parsePublicConnectorCatalogResponse({ status: "ok", count: 1, connectors: [] }),
    /count does not match/,
  );
  assert.throws(
    () => parsePublicConnectorCatalogResponse({
      status: "ok",
      count: 1,
      connectors: [{ slug: "github", name: "GitHub", status: "active", connectionStatus: "connected-ish" }],
    }),
    /invalid connection state/,
  );
});
