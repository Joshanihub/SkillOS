import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import Redis from "ioredis";
import {
  getDistributedStateAdapter,
  InMemoryDistributedAdapter,
  RedisDistributedAdapter,
} from "./distributed-state-adapter";

const OVERSIZED_TRANSITION_MESSAGE_BYTES = 8_193;

class FakeRedisSubscriber extends EventEmitter {
  constructor(private readonly bus?: FakeRedisPubSubBus) {
    super();
  }

  public subscribeCalls = 0;
  public unsubscribeCalls = 0;
  public disconnectCalls = 0;
  public failSubscribe = false;

  async subscribe(_channel: string): Promise<number> {
    this.subscribeCalls += 1;
    if (this.failSubscribe) throw new Error("subscription unavailable");
    this.bus?.add(this);
    return 1;
  }

  async unsubscribe(_channel: string): Promise<number> {
    this.unsubscribeCalls += 1;
    this.bus?.remove(this);
    return 1;
  }

  disconnect(): void {
    this.disconnectCalls += 1;
  }
}

class FakeRedisPubSubBus {
  private subscribers = new Set<FakeRedisSubscriber>();

  add(subscriber: FakeRedisSubscriber): void {
    this.subscribers.add(subscriber);
  }

  remove(subscriber: FakeRedisSubscriber): void {
    this.subscribers.delete(subscriber);
  }

  publish(channel: string, message: string): number {
    for (const subscriber of this.subscribers) subscriber.emit("message", channel, message);
    return this.subscribers.size;
  }
}

function fakeRedisClient(subscriber: FakeRedisSubscriber, commandOverrides: Record<string, unknown> = {}): Redis {
  return {
    duplicate: () => subscriber,
    ...commandOverrides,
  } as unknown as Redis;
}

const validTransition = {
  consortiumId: "consortium-1",
  fromState: "CLOSED" as const,
  toState: "OPEN" as const,
  reason: "threshold exceeded",
  slashReceiptUri: "cas://receipt/1",
  transitionedAt: 1_800_000_000_000,
  nodeId: "node-1",
};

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

test("Redis adapter reports missing clients and provider failures without using local memory", async () => {
  const missingClient = new RedisDistributedAdapter();
  assert.equal(missingClient.name, "redis-pubsub-best-effort");
  await assert.rejects(missingClient.acquireLease("resource"), /client is not configured/);
  await assert.rejects(missingClient.onCircuitTransition(() => undefined), /client is not configured/);

  let setAttempts = 0;
  const unreachableRedis = new RedisDistributedAdapter(fakeRedisClient(new FakeRedisSubscriber(), {
    async set() {
      setAttempts += 1;
      throw new Error("connection refused");
    },
  }));
  await assert.rejects(unreachableRedis.acquireLease("resource"), /local fallback is disabled/);
  assert.equal(setAttempts, 1);
});

test("Redis epoch CAS distinguishes conflicts from invalid provider responses", async () => {
  const conflictAdapter = new RedisDistributedAdapter(fakeRedisClient(new FakeRedisSubscriber(), {
    async eval() { return -1; },
    async get() { return "3"; },
  }));
  assert.deepEqual(
    await conflictAdapter.advanceMonotonicEpoch("session-1", 2, "ab"),
    { success: false, newEpoch: 3, reason: "Epoch conflict under Redis CAS" }
  );

  const invalidResponseAdapter = new RedisDistributedAdapter(fakeRedisClient(new FakeRedisSubscriber(), {
    async eval() { return "not-an-integer"; },
  }));
  await assert.rejects(
    invalidResponseAdapter.advanceMonotonicEpoch("session-1", 0, "ab"),
    /compare-and-swap failed/
  );

  const invalidEpochAdapter = new RedisDistributedAdapter(fakeRedisClient(new FakeRedisSubscriber(), {
    async get() { return "not-an-epoch"; },
  }));
  await assert.rejects(invalidEpochAdapter.getMonotonicEpoch("session-1"), /epoch read failed/);
});

test("Redis circuit transitions are delivered through one dedicated subscription", async () => {
  const subscriber = new FakeRedisSubscriber();
  const adapter = new RedisDistributedAdapter(fakeRedisClient(subscriber));
  const received: unknown[] = [];

  const unsubscribeFirst = await adapter.onCircuitTransition(event => received.push(event));
  const unsubscribeSecond = await adapter.onCircuitTransition(event => received.push(event));
  assert.equal(subscriber.subscribeCalls, 1);

  subscriber.emit("message", "circuit-transitions", JSON.stringify(validTransition));
  assert.deepEqual(received, [validTransition, validTransition]);

  await unsubscribeFirst();
  await unsubscribeFirst();
  subscriber.emit("message", "circuit-transitions", JSON.stringify(validTransition));
  assert.equal(received.length, 3);
  assert.equal(subscriber.disconnectCalls, 0);

  await unsubscribeSecond();
  assert.equal(subscriber.unsubscribeCalls, 1);
  assert.equal(subscriber.disconnectCalls, 1);
});

test("separate Redis adapters exchange a published circuit transition", async () => {
  const bus = new FakeRedisPubSubBus();
  const subscriber = new FakeRedisSubscriber(bus);
  const publisher = new RedisDistributedAdapter({
    async set() {
      return "OK";
    },
    async publish(channel: string, message: string) {
      return bus.publish(channel, message);
    },
  } as unknown as Redis);
  const consumer = new RedisDistributedAdapter(fakeRedisClient(subscriber));
  let received: unknown;
  const unsubscribe = await consumer.onCircuitTransition(event => { received = event; });

  await publisher.publishCircuitTransition(validTransition);
  assert.deepEqual(received, validTransition);

  await unsubscribe();
});

test("Redis circuit subscription rejects invalid and oversized payloads", async () => {
  const subscriber = new FakeRedisSubscriber();
  const adapter = new RedisDistributedAdapter(fakeRedisClient(subscriber));
  let received = 0;
  const unsubscribe = await adapter.onCircuitTransition(() => { received += 1; });

  subscriber.emit("message", "circuit-transitions", "not-json");
  subscriber.emit("message", "other-channel", JSON.stringify(validTransition));
  subscriber.emit("message", "circuit-transitions", JSON.stringify({ ...validTransition, toState: "UNKNOWN" }));
  subscriber.emit("message", "circuit-transitions", "x".repeat(OVERSIZED_TRANSITION_MESSAGE_BYTES));
  subscriber.emit("message", "circuit-transitions", JSON.stringify(validTransition));
  assert.equal(received, 1);

  await unsubscribe();
});

test("Redis subscription setup failure rejects registration and closes the subscriber", async () => {
  const subscriber = new FakeRedisSubscriber();
  subscriber.failSubscribe = true;
  const adapter = new RedisDistributedAdapter(fakeRedisClient(subscriber));

  await assert.rejects(adapter.onCircuitTransition(() => undefined), /subscription failed/);
  assert.equal(subscriber.disconnectCalls, 1);
});

test("real Redis leases, epochs, and Pub/Sub work across adapter connections", {
  skip: !process.env.SKILLOS_TEST_REDIS_URL,
}, async () => {
  const redisUrl = process.env.SKILLOS_TEST_REDIS_URL;
  assert.ok(redisUrl, "Set SKILLOS_TEST_REDIS_URL to a disposable Redis instance");
  const redisHost = new URL(redisUrl).hostname;
  assert.ok(
    ["127.0.0.1", "localhost", "[::1]"].includes(redisHost),
    "Redis integration tests may only write to a loopback service"
  );
  const publisherClient = new Redis(redisUrl, { maxRetriesPerRequest: 1, connectTimeout: 1_500 });
  const consumerClient = new Redis(redisUrl, { maxRetriesPerRequest: 1, connectTimeout: 1_500 });
  const publisher = new RedisDistributedAdapter(publisherClient);
  const consumer = new RedisDistributedAdapter(consumerClient);
  const event = {
    ...validTransition,
    consortiumId: `adapter-test-${process.pid}-${Date.now()}`,
  };
  const leaseResourceKey = `adapter-test-lease-${event.consortiumId}`;
  let unsubscribe: (() => Promise<void>) | undefined;
  let timeout: NodeJS.Timeout | undefined;

  try {
    await Promise.all([publisherClient.ping(), consumerClient.ping()]);

    const firstLease = await publisher.acquireLease(leaseResourceKey, 5_000);
    assert.ok(firstLease);
    assert.equal(await consumer.acquireLease(leaseResourceKey, 5_000), null);
    await firstLease.release();
    const leaseAfterRelease = await consumer.acquireLease(leaseResourceKey, 5_000);
    assert.ok(leaseAfterRelease);
    await leaseAfterRelease.release();

    assert.equal(await publisher.getMonotonicEpoch(event.consortiumId), 0);
    const concurrentAdvances = await Promise.all([
      publisher.advanceMonotonicEpoch(event.consortiumId, 0, "a0"),
      consumer.advanceMonotonicEpoch(event.consortiumId, 0, "b0"),
    ]);
    assert.equal(concurrentAdvances.filter(result => result.success).length, 1);
    assert.equal(concurrentAdvances.filter(result => !result.success).length, 1);
    assert.equal(await publisher.getMonotonicEpoch(event.consortiumId), 1);

    let resolveReceived!: (candidate: unknown) => void;
    const receivedEvent = new Promise<unknown>((resolve, reject) => {
      resolveReceived = resolve;
      timeout = setTimeout(() => reject(new Error("Redis Pub/Sub delivery timed out")), 3_000);
    });
    unsubscribe = await consumer.onCircuitTransition(candidate => {
      if (candidate.consortiumId === event.consortiumId) resolveReceived(candidate);
    });
    await publisher.publishCircuitTransition(event);
    assert.deepEqual(await receivedEvent, event);
    assert.equal(await consumer.getCircuitState(event.consortiumId), "OPEN");
  } finally {
    if (timeout) clearTimeout(timeout);
    await unsubscribe?.();
    await publisherClient.del(
      `circuit:${event.consortiumId}`,
      `lock:${leaseResourceKey}`,
      `epoch:${event.consortiumId}`,
      `payload:${event.consortiumId}`
    ).catch(() => 0);
    publisherClient.disconnect();
    consumerClient.disconnect();
  }
});
