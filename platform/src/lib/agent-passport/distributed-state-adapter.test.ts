import assert from "node:assert/strict";
import test from "node:test";
import {
  getDistributedStateAdapter,
  InMemoryDistributedAdapter,
  RedisDistributedAdapter,
} from "./distributed-state-adapter";

test("distributed operations fail closed until a shared adapter is configured", async () => {
  const adapter = getDistributedStateAdapter();
  assert.equal(adapter.name, "unavailable");
  await assert.rejects(adapter.acquireLease("session:1"), /requires an explicitly configured shared adapter/);
});

test("in-memory adapter provides process-local test state and validates lease bounds", async () => {
  const adapter = new InMemoryDistributedAdapter();
  const lease = await adapter.acquireLease("test-resource", 1000);
  assert.ok(lease);
  assert.equal(await adapter.acquireLease("test-resource", 1000), null);
  await lease.release();
  assert.ok(await adapter.acquireLease("test-resource", 1000));
  await assert.rejects(adapter.acquireLease("test-resource", 0), /positive integer TTL/);
});

test("incomplete Redis adapter reports missing behavior instead of using local memory", async () => {
  const missingClient = new RedisDistributedAdapter();
  assert.equal(missingClient.name, "redis-kv-only");
  await assert.rejects(missingClient.acquireLease("resource"), /client is not configured/);
  assert.throws(() => missingClient.onCircuitTransition(() => undefined), /not implemented/);

  let setAttempts = 0;
  const unreachableRedis = new RedisDistributedAdapter({
    async set() {
      setAttempts += 1;
      throw new Error("connection refused");
    },
  });
  await assert.rejects(unreachableRedis.acquireLease("resource"), /local fallback is disabled/);
  assert.equal(setAttempts, 1);
});
