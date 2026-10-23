/**
 * Explicit process-local, incomplete Redis, and unavailable state adapters.
 *
 * Implements "The One Decision Requiring Revisit As The System Grows":
 * The default adapter is unavailable. In-memory state is only for tests and a
 * single process. Redis key/value operations do not include cross-process
 * subscriptions, so this module does not claim complete distributed consensus.
 */

import { EventEmitter } from "events";
import { randomBytes } from "node:crypto";
import type Redis from "ioredis";

const CIRCUIT_TRANSITIONS_CHANNEL = "circuit-transitions";
const MAX_CIRCUIT_TRANSITION_BYTES = 8_192;
const MAX_CIRCUIT_TRANSITION_TEXT_LENGTH = 2_048;
const REDIS_SUBSCRIBER_CONNECT_TIMEOUT_MS = 1_500;
const REDIS_SUBSCRIBER_COMMAND_TIMEOUT_MS = 1_500;
const REDIS_SUBSCRIBER_MAX_RETRIES = 1;

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitTransitionEvent {
  consortiumId: string;
  fromState: CircuitState;
  toState: CircuitState;
  reason: string;
  slashReceiptUri?: string;
  transitionedAt: number;
  nodeId: string;
}

export type CircuitTransitionUnsubscribe = () => Promise<void>;

export interface MonotonicLease {
  leaseToken: string;
  resourceKey: string;
  acquiredAt: number;
  expiresAt: number;
  release: () => Promise<void>;
}

export interface DistributedStateAdapter {
  name: string;
  acquireLease(resourceKey: string, ttlMs?: number): Promise<MonotonicLease | null>;
  getMonotonicEpoch(sessionId: string): Promise<number>;
  advanceMonotonicEpoch(
    sessionId: string,
    expectedEpoch: number,
    statePayloadHex: string
  ): Promise<{ success: boolean; newEpoch: number; reason?: string }>;
  getCircuitState(consortiumId: string): Promise<CircuitState | null>;
  publishCircuitTransition(event: CircuitTransitionEvent): Promise<void>;
  onCircuitTransition(handler: (event: CircuitTransitionEvent) => void): Promise<CircuitTransitionUnsubscribe>;
  clear(): Promise<void>;
}

// Process-local state is for isolated tests only; it is not shared between
// workers, containers, or regions.

export class InMemoryDistributedAdapter implements DistributedStateAdapter {
  public readonly name = "in-memory";
  private leases = new Map<string, { token: string; expiresAt: number }>();
  private epochs = new Map<string, { epoch: number; payload: string }>();
  private circuitStates = new Map<string, CircuitState>();
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  async acquireLease(resourceKey: string, ttlMs = 5000): Promise<MonotonicLease | null> {
    if (!resourceKey || !Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
      throw new Error("Lease resource key and a positive integer TTL are required");
    }
    const now = Date.now();
    const existing = this.leases.get(resourceKey);

    if (existing && existing.expiresAt > now) {
      // Lease is currently active and held by another operation
      return null;
    }

    const leaseToken = randomBytes(16).toString("hex");
    const expiresAt = now + ttlMs;
    this.leases.set(resourceKey, { token: leaseToken, expiresAt });

    const release = async () => {
      const current = this.leases.get(resourceKey);
      if (current && current.token === leaseToken) {
        this.leases.delete(resourceKey);
      }
    };

    return {
      leaseToken,
      resourceKey,
      acquiredAt: now,
      expiresAt,
      release,
    };
  }

  async getMonotonicEpoch(sessionId: string): Promise<number> {
    const entry = this.epochs.get(sessionId);
    return entry ? entry.epoch : 0;
  }

  async advanceMonotonicEpoch(
    sessionId: string,
    expectedEpoch: number,
    statePayloadHex: string
  ): Promise<{ success: boolean; newEpoch: number; reason?: string }> {
    const current = this.epochs.get(sessionId);
    const currentEpoch = current ? current.epoch : 0;

    if (currentEpoch !== expectedEpoch) {
      return {
        success: false,
        newEpoch: currentEpoch,
        reason: `Epoch conflict: expected ${expectedEpoch}, current is ${currentEpoch}`,
      };
    }

    const nextEpoch = currentEpoch + 1;
    this.epochs.set(sessionId, { epoch: nextEpoch, payload: statePayloadHex });
    return { success: true, newEpoch: nextEpoch };
  }

  async getCircuitState(consortiumId: string): Promise<CircuitState | null> {
    return this.circuitStates.get(consortiumId) || null;
  }

  async publishCircuitTransition(event: CircuitTransitionEvent): Promise<void> {
    this.circuitStates.set(event.consortiumId, event.toState);
    this.emitter.emit("circuit-transition", event);
  }

  async onCircuitTransition(handler: (event: CircuitTransitionEvent) => void): Promise<CircuitTransitionUnsubscribe> {
    this.emitter.on("circuit-transition", handler);
    return async () => { this.emitter.off("circuit-transition", handler); };
  }

  async clear(): Promise<void> {
    this.leases.clear();
    this.epochs.clear();
    this.circuitStates.clear();
  }
}

function parseCircuitTransitionMessage(message: string): CircuitTransitionEvent | null {
  if (Buffer.byteLength(message, "utf8") > MAX_CIRCUIT_TRANSITION_BYTES) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(message);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;

  const candidate = parsed as Record<string, unknown>;
  const isCircuitState = (value: unknown): value is CircuitState =>
    value === "CLOSED" || value === "OPEN" || value === "HALF_OPEN";
  const isBoundedText = (value: unknown, maxLength = MAX_CIRCUIT_TRANSITION_TEXT_LENGTH): value is string =>
    typeof value === "string" && value.length > 0 && value.length <= maxLength;

  if (
    !isBoundedText(candidate.consortiumId, 128) ||
    !isCircuitState(candidate.fromState) ||
    !isCircuitState(candidate.toState) ||
    !isBoundedText(candidate.reason, 500) ||
    !Number.isSafeInteger(candidate.transitionedAt) ||
    Number(candidate.transitionedAt) < 0 ||
    !isBoundedText(candidate.nodeId, 128) ||
    (candidate.slashReceiptUri !== undefined && !isBoundedText(candidate.slashReceiptUri))
  ) {
    return null;
  }

  return {
    consortiumId: candidate.consortiumId,
    fromState: candidate.fromState,
    toState: candidate.toState,
    reason: candidate.reason,
    ...(candidate.slashReceiptUri === undefined ? {} : { slashReceiptUri: candidate.slashReceiptUri }),
    transitionedAt: Number(candidate.transitionedAt),
    nodeId: candidate.nodeId,
  };
}

// Redis adapter uses a dedicated duplicate connection for Pub/Sub so the
// subscriber never puts the command connection into Redis subscriber mode.

export class RedisDistributedAdapter implements DistributedStateAdapter {
  public readonly name = "redis-pubsub-best-effort";
  private redisClient?: Redis;
  private redisSubscriber?: Redis;
  private subscriptionReady?: Promise<void>;
  private transitionHandlers = new Set<(event: CircuitTransitionEvent) => void>();
  private messageListener?: (channel: string, message: string) => void;

  constructor(redisClient?: Redis) {
    this.redisClient = redisClient;
  }

  async acquireLease(resourceKey: string, ttlMs = 5000): Promise<MonotonicLease | null> {
    if (!this.redisClient) {
      throw new Error("Redis distributed-state client is not configured");
    }
    const redisClient = this.redisClient;
    if (!resourceKey || !Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
      throw new Error("Lease resource key and a positive integer TTL are required");
    }
    const token = randomBytes(16).toString("hex");
    // Redis SET key token PX ttlMs NX
    try {
      const res = await redisClient.set(`lock:${resourceKey}`, token, "PX", ttlMs, "NX");
      if (res !== "OK") return null;
      return {
        leaseToken: token,
        resourceKey,
        acquiredAt: Date.now(),
        expiresAt: Date.now() + ttlMs,
        release: async () => {
          // Lua script: if redis.call("get",KEYS[1]) == ARGV[1] then return redis.call("del",KEYS[1]) else return 0 end
          await redisClient.eval(
            'if redis.call("get",KEYS[1]) == ARGV[1] then return redis.call("del",KEYS[1]) else return 0 end',
            1,
            `lock:${resourceKey}`,
            token
          );
        },
      };
    } catch (error) {
      throw new Error("Redis lease acquisition failed; local fallback is disabled", { cause: error });
    }
  }

  async getMonotonicEpoch(sessionId: string): Promise<number> {
    if (!this.redisClient) throw new Error("Redis distributed-state client is not configured");
    try {
      const val = await this.redisClient.get(`epoch:${sessionId}`);
      if (val === null || val === undefined) return 0;
      const epoch = Number(val);
      if (!Number.isSafeInteger(epoch) || epoch < 0) throw new Error("Stored Redis epoch is invalid");
      return epoch;
    } catch (error) {
      throw new Error("Redis epoch read failed; local fallback is disabled", { cause: error });
    }
  }

  async advanceMonotonicEpoch(
    sessionId: string,
    expectedEpoch: number,
    statePayloadHex: string
  ): Promise<{ success: boolean; newEpoch: number; reason?: string }> {
    if (!this.redisClient) throw new Error("Redis distributed-state client is not configured");
    if (!sessionId || !Number.isSafeInteger(expectedEpoch) || expectedEpoch < 0) {
      throw new Error("A session ID and non-negative expected epoch are required");
    }
    // Atomic CAS Lua script
    const lua = `
      local cur = tonumber(redis.call('get', KEYS[1]) or '0')
      if cur == tonumber(ARGV[1]) then
        local nxt = cur + 1
        redis.call('set', KEYS[1], tostring(nxt))
        redis.call('set', KEYS[2], ARGV[2])
        return nxt
      else
        return -1
      end
    `;
    try {
      const res = await this.redisClient.eval(
        lua,
        2,
        `epoch:${sessionId}`,
        `payload:${sessionId}`,
        expectedEpoch.toString(),
        statePayloadHex
      );
      if (typeof res === "number" && Number.isSafeInteger(res) && res > 0) {
        return { success: true, newEpoch: res };
      }
      if (res !== -1) throw new Error("Redis epoch compare-and-swap returned an invalid response");
      return {
        success: false,
        newEpoch: await this.getMonotonicEpoch(sessionId),
        reason: "Epoch conflict under Redis CAS",
      };
    } catch (error) {
      throw new Error("Redis epoch compare-and-swap failed; local fallback is disabled", { cause: error });
    }
  }

  async getCircuitState(consortiumId: string): Promise<CircuitState | null> {
    if (!this.redisClient) throw new Error("Redis distributed-state client is not configured");
    try {
      const value = await this.redisClient.get(`circuit:${consortiumId}`);
      if (value === null || value === undefined) return null;
      if (value !== "CLOSED" && value !== "OPEN" && value !== "HALF_OPEN") {
        throw new Error("Stored Redis circuit state is invalid");
      }
      return value;
    } catch (error) {
      throw new Error("Redis circuit-state read failed; local fallback is disabled", { cause: error });
    }
  }

  async publishCircuitTransition(event: CircuitTransitionEvent): Promise<void> {
    if (!this.redisClient) throw new Error("Redis distributed-state client is not configured");
    try {
      await this.redisClient.set(`circuit:${event.consortiumId}`, event.toState);
      await this.redisClient.publish(CIRCUIT_TRANSITIONS_CHANNEL, JSON.stringify(event));
    } catch (error) {
      throw new Error("Redis circuit-transition publish failed; local fallback is disabled", { cause: error });
    }
  }

  async onCircuitTransition(handler: (event: CircuitTransitionEvent) => void): Promise<CircuitTransitionUnsubscribe> {
    if (!this.redisClient) throw new Error("Redis distributed-state client is not configured");

    const subscriber = this.getOrCreateSubscriber();
    const registeredHandler = (event: CircuitTransitionEvent) => handler(event);
    this.transitionHandlers.add(registeredHandler);

    if (!this.subscriptionReady) {
      this.subscriptionReady = (async () => {
        if (subscriber.status === "wait") await subscriber.connect();
        await subscriber.subscribe(CIRCUIT_TRANSITIONS_CHANNEL);
      })()
        .catch((error: unknown) => {
          this.subscriptionReady = undefined;
          throw new Error("Redis circuit-transition subscription failed", { cause: error });
        });
    }

    try {
      await this.subscriptionReady;
    } catch (error) {
      await this.removeTransitionHandler(registeredHandler, subscriber);
      throw error;
    }

    let active = true;
    return async () => {
      if (!active) return;
      active = false;
      await this.removeTransitionHandler(registeredHandler, subscriber);
    };
  }

  async clear(): Promise<void> {
    throw new Error("Redis adapter clear is unsupported; refusing an unscoped delete");
  }

  private getOrCreateSubscriber(): Redis {
    if (this.redisSubscriber) return this.redisSubscriber;
    if (!this.redisClient) throw new Error("Redis distributed-state client is not configured");

    const subscriber = this.redisClient.duplicate({
      lazyConnect: true,
      maxRetriesPerRequest: REDIS_SUBSCRIBER_MAX_RETRIES,
      connectTimeout: REDIS_SUBSCRIBER_CONNECT_TIMEOUT_MS,
      commandTimeout: REDIS_SUBSCRIBER_COMMAND_TIMEOUT_MS,
      enableOfflineQueue: false,
    });
    this.messageListener = (channel, message) => {
      if (channel !== CIRCUIT_TRANSITIONS_CHANNEL) return;
      const event = parseCircuitTransitionMessage(message);
      if (!event) {
        console.warn("[RedisDistributedAdapter] Rejected circuit-transition message", {
          component: "redis-distributed-state-adapter",
          check: "transition-payload-validation",
          reason: "invalid-or-oversized-payload",
        });
        return;
      }

      for (const registeredHandler of this.transitionHandlers) {
        try {
          registeredHandler(event);
        } catch (error) {
          console.error("[RedisDistributedAdapter] Circuit-transition handler failed", {
            component: "redis-distributed-state-adapter",
            check: "transition-handler",
            errorType: error instanceof Error ? error.name : "UnknownError",
          });
        }
      }
    };
    subscriber.on("message", this.messageListener);
    subscriber.on("error", (error: Error) => {
      console.warn("[RedisDistributedAdapter] Subscriber connection error", {
        component: "redis-distributed-state-adapter",
        check: "subscriber-connection",
        errorType: error.name,
      });
    });
    this.redisSubscriber = subscriber;
    return subscriber;
  }

  private async removeTransitionHandler(
    handler: (event: CircuitTransitionEvent) => void,
    subscriber: Redis
  ): Promise<void> {
    this.transitionHandlers.delete(handler);
    if (this.transitionHandlers.size > 0 || this.redisSubscriber !== subscriber) return;

    const wasSubscribed = this.subscriptionReady !== undefined;
    this.redisSubscriber = undefined;
    this.subscriptionReady = undefined;
    if (this.messageListener) subscriber.off("message", this.messageListener);
    this.messageListener = undefined;
    try {
      if (wasSubscribed) await subscriber.unsubscribe(CIRCUIT_TRANSITIONS_CHANNEL);
    } catch (error) {
      console.warn("[RedisDistributedAdapter] Subscriber cleanup failed", {
        component: "redis-distributed-state-adapter",
        check: "subscriber-unsubscribe",
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
    } finally {
      subscriber.disconnect();
    }
  }
}

// ── Singleton Global Adapter ───────────────────────────────────────────────

class UnavailableDistributedAdapter implements DistributedStateAdapter {
  public readonly name = "unavailable";

  private fail(operation: string): never {
    throw new Error(`Distributed state is unavailable: ${operation} requires an explicitly configured shared adapter`);
  }

  async acquireLease(_resourceKey: string, _ttlMs?: number): Promise<MonotonicLease | null> {
    return this.fail("lease acquisition");
  }

  async getMonotonicEpoch(_sessionId: string): Promise<number> {
    return this.fail("epoch reads");
  }

  async advanceMonotonicEpoch(
    _sessionId: string,
    _expectedEpoch: number,
    _statePayloadHex: string,
  ): Promise<{ success: boolean; newEpoch: number; reason?: string }> {
    return this.fail("epoch compare-and-swap");
  }

  async getCircuitState(_consortiumId: string): Promise<CircuitState | null> {
    return this.fail("circuit-state reads");
  }

  async publishCircuitTransition(_event: CircuitTransitionEvent): Promise<void> {
    return this.fail("circuit-transition publishing");
  }

  onCircuitTransition(_handler: (event: CircuitTransitionEvent) => void): Promise<CircuitTransitionUnsubscribe> {
    return this.fail("circuit-transition subscriptions");
  }

  async clear(): Promise<void> {
    return this.fail("state clearing");
  }
}

let activeAdapter: DistributedStateAdapter = new UnavailableDistributedAdapter();

export function setDistributedStateAdapter(adapter: DistributedStateAdapter): void {
  activeAdapter = adapter;
}

export function getDistributedStateAdapter(): DistributedStateAdapter {
  return activeAdapter;
}
