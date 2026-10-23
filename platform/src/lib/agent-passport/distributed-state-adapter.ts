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
  onCircuitTransition(handler: (event: CircuitTransitionEvent) => void): () => void;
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

  onCircuitTransition(handler: (event: CircuitTransitionEvent) => void): () => void {
    this.emitter.on("circuit-transition", handler);
    return () => this.emitter.off("circuit-transition", handler);
  }

  async clear(): Promise<void> {
    this.leases.clear();
    this.epochs.clear();
    this.circuitStates.clear();
  }
}

// Redis adapter for key/value operations only; event subscription is unavailable.

export class RedisDistributedAdapter implements DistributedStateAdapter {
  public readonly name = "redis-kv-only";
  private redisClient?: any;

  constructor(redisClient?: any) {
    this.redisClient = redisClient;
  }

  async acquireLease(resourceKey: string, ttlMs = 5000): Promise<MonotonicLease | null> {
    if (!this.redisClient) {
      throw new Error("Redis distributed-state client is not configured");
    }
    if (!resourceKey || !Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
      throw new Error("Lease resource key and a positive integer TTL are required");
    }
    const token = randomBytes(16).toString("hex");
    // Redis SET key token NX PX ttlMs
    try {
      const res = await this.redisClient.set(`lock:${resourceKey}`, token, "NX", "PX", ttlMs);
      if (res !== "OK") return null;
      return {
        leaseToken: token,
        resourceKey,
        acquiredAt: Date.now(),
        expiresAt: Date.now() + ttlMs,
        release: async () => {
          // Lua script: if redis.call("get",KEYS[1]) == ARGV[1] then return redis.call("del",KEYS[1]) else return 0 end
          await this.redisClient.eval(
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
      if (res > 0) return { success: true, newEpoch: res };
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
      await this.redisClient.publish("circuit-transitions", JSON.stringify(event));
    } catch (error) {
      throw new Error("Redis circuit-transition publish failed; local fallback is disabled", { cause: error });
    }
  }

  onCircuitTransition(handler: (event: CircuitTransitionEvent) => void): () => void {
    void handler;
    throw new Error("Redis cross-process event subscription is not implemented");
  }

  async clear(): Promise<void> {
    throw new Error("Redis adapter clear is unsupported; refusing an unscoped delete");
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

  onCircuitTransition(_handler: (event: CircuitTransitionEvent) => void): () => void {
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
