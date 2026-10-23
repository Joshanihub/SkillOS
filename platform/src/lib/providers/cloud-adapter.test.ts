import assert from "node:assert/strict";
import test from "node:test";
import { CloudAdapter } from "./cloud-adapter";

test("cloud adapter reports unavailable until a provider executor is configured", async () => {
  const adapter = new CloudAdapter();
  const result = await adapter.executeCloudAction({ targetEnvironment: "production" } as never);

  assert.equal(result.success, false);
  assert.equal(result.status, "UNAVAILABLE");
  assert.match(result.reason, /No cloud action was attempted/);
});
