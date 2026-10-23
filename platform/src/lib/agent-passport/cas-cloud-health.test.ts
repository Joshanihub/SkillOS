import assert from "node:assert/strict";
import test from "node:test";
import { CasCloudAdapterError, probeCasCloudStorageHealth, type CasCloudAdapter } from "./cas-cloud-adapters";

function createHealthAdapter(
  driverName: string,
  checkHealth: () => Promise<void>,
): Pick<CasCloudAdapter, "driverName" | "checkHealth"> {
  return { driverName, checkHealth };
}

test("CAS cloud health distinguishes an unconfigured adapter", async () => {
  const adapter = createHealthAdapter("NullAdapter", async () => {
    throw new Error("No provider is configured.");
  });

  assert.equal(await probeCasCloudStorageHealth(adapter), "not_configured");
});

test("CAS cloud health reports reachable only after a successful provider check", async () => {
  const adapter = createHealthAdapter("CloudflareR2", async () => {});

  assert.equal(await probeCasCloudStorageHealth(adapter), "reachable");
});

test("CAS cloud health reports provider failures as unavailable", async () => {
  const adapter = createHealthAdapter("CloudflareR2", async () => {
    throw new CasCloudAdapterError("CloudflareR2", "HEALTH", "HTTP 403");
  });

  const warnings: unknown[][] = [];
  const originalWarn = console.warn;
  console.warn = (...fields: unknown[]) => warnings.push(fields);
  try {
    assert.equal(await probeCasCloudStorageHealth(adapter), "unavailable");
  } finally {
    console.warn = originalWarn;
  }

  assert.equal(warnings.length, 1);
  const fields = warnings[0]?.[1] as Record<string, unknown>;
  assert.equal(fields.component, "cas-storage");
  assert.equal(fields.driver, "CloudflareR2");
  assert.equal(fields.operation, "HEALTH");
  assert.equal(fields.httpStatus, 403);
  assert.doesNotMatch(JSON.stringify(fields), /HTTP 403/);
});

test("CAS cloud health logs only safe metadata for unexpected provider errors", async () => {
  const adapter = createHealthAdapter("CloudflareR2", async () => {
    const error = new Error("secret-like provider response");
    error.name = "secret-like provider error name";
    throw error;
  });

  const warnings: unknown[][] = [];
  const originalWarn = console.warn;
  console.warn = (...fields: unknown[]) => warnings.push(fields);
  try {
    assert.equal(await probeCasCloudStorageHealth(adapter), "unavailable");
  } finally {
    console.warn = originalWarn;
  }

  const fields = warnings[0]?.[1] as Record<string, unknown>;
  assert.equal(fields.driver, "CloudflareR2");
  assert.equal(fields.operation, "unknown");
  assert.equal(fields.errorType, "Error");
  assert.equal("httpStatus" in fields, false);
  assert.doesNotMatch(JSON.stringify(fields), /secret-like provider/);
});
