import assert from "node:assert/strict";
import test from "node:test";
import { probeCasCloudStorageHealth, type CasCloudAdapter } from "./cas-cloud-adapters";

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
    throw new Error("Access denied");
  });

  assert.equal(await probeCasCloudStorageHealth(adapter), "unavailable");
});
