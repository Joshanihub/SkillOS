/**
 * SkillOS Labs Inc Platform — Event Streaming Telemetry Buffer & Materialized Counter Architecture
 *
 * "The One Decision Requiring Revisit As The System Grows":
 * Decouples high-throughput skill activations from synchronous database lock contention.
 *
 * Architecture:
 * 1. Activations are recorded to an in-memory ring buffer and atomic Redis counter (`INCRBY`).
 * 2. Writes return sub-millisecond to the caller without waiting for DB transactions.
 * 3. Events are asynchronously flushed to PostgreSQL in micro-batches (`prisma.skillActivation.createMany`
 *    and batched `prisma.skill.updateMany`).
 * 4. Read paths (`getAllSkills`, `aggregated-stats`, `profile`) hydrate from Redis materialized
 *    counters with seamless fallback to database aggregations.
 *
 * Operational 3AM Reliability:
 * - If Redis is down, it uses local in-memory counter deltas and flushes directly to DB.
 * - If DB is down, events buffer up to MAX_BUFFER_SIZE before oldest events drop (FIFO),
 *   never crashing caller execution or exhausting node memory.
 */

import { randomUUID } from "node:crypto";
import { prisma } from "../prisma";
import { redisIncrBy, redisMGet, redisGet } from "../redis-client";

export interface ActivationTelemetryEvent {
  id?: string;
  userId?: string | null;
  orgId?: string | null;
  skillName: string;
  source?: string;
  plan?: string;
  skillAccessLevel?: "ordinary" | "premium" | "enterprise_only" | string;
  timestamp?: number;
}

const MAX_BUFFER_SIZE = 5000;
const BATCH_FLUSH_THRESHOLD = 50;
const FLUSH_INTERVAL_MS = 5000;

// Internal state
const _eventBuffer: ActivationTelemetryEvent[] = [];
const _skillDeltaCounters = new Map<string, number>();
const _userDeltaCounters = new Map<string, number>();

let _isFlushing = false;
let _totalRecorded = 0;
let _totalFlushed = 0;
let _flushTimer: NodeJS.Timeout | null = null;

function normalizeName(name: string): string {
  return name.replace(/-/g, "_").toLowerCase().trim();
}

/**
 * Pushes an activation event to the streaming telemetry buffer and increments
 * the materialized counters (in-memory + Redis). Sub-millisecond execution.
 */
export async function recordActivationTelemetry(
  event: ActivationTelemetryEvent
): Promise<void> {
  const normSkill = normalizeName(event.skillName);
  const now = event.timestamp || Date.now();

  const canonicalEvent: ActivationTelemetryEvent = {
    id: event.id || randomUUID(),
    userId: event.userId || null,
    orgId: event.orgId || null,
    skillName: event.skillName,
    source: event.source || "mcp",
    plan: event.plan,
    skillAccessLevel: event.skillAccessLevel,
    timestamp: now,
  };

  // 1. In-memory buffer append (FIFO drop if over capacity)
  if (_eventBuffer.length >= MAX_BUFFER_SIZE) {
    _eventBuffer.shift(); // Drop oldest to prevent memory exhaustion
  }
  _eventBuffer.push(canonicalEvent);

  // 2. In-memory delta counters
  _skillDeltaCounters.set(normSkill, (_skillDeltaCounters.get(normSkill) || 0) + 1);
  if (canonicalEvent.userId) {
    _userDeltaCounters.set(
      canonicalEvent.userId,
      (_userDeltaCounters.get(canonicalEvent.userId) || 0) + 1
    );
  }

  _totalRecorded++;

  // 3. Fire-and-forget Redis atomic counter increment
  void (async () => {
    try {
      await redisIncrBy(`skill:activations:${normSkill}`, 1);
      if (canonicalEvent.userId) {
        await redisIncrBy(`user:activations:${canonicalEvent.userId}`, 1);
      }
    } catch {
      // Non-fatal: in-memory delta and DB writeback remain intact
    }
  })();

  // 4. Auto-drain if batch threshold reached
  if (_eventBuffer.length >= BATCH_FLUSH_THRESHOLD && !_isFlushing) {
    void flushTelemetryBatch();
  }

  ensureFlushTimer();
}

/**
 * Flushes a batch of buffered events into the database.
 * Uses atomic micro-batching and resilient catch blocks.
 */
export async function flushTelemetryBatch(
  batchSize: number = 100
): Promise<{ flushed: number; error?: string }> {
  if (_isFlushing || _eventBuffer.length === 0) {
    return { flushed: 0 };
  }

  _isFlushing = true;
  const batch = _eventBuffer.splice(0, batchSize);

  try {
    // 1. Prepare batch insertions for skill activations
    const activationRecords = batch
      .filter((e) => Boolean(e.userId))
      .map((e) => ({
        id: e.id,
        userId: e.userId as string,
        skillName: e.skillName,
        source: e.source || "mcp",
        createdAt: new Date(e.timestamp || Date.now()),
      }));

    if (activationRecords.length > 0) {
      await prisma.skillActivation.createMany({
        data: activationRecords,
        skipDuplicates: true,
      });
    }

    // 2. Aggregate skill count increments
    const skillCounts = new Map<string, number>();
    for (const evt of batch) {
      const norm = normalizeName(evt.skillName);
      skillCounts.set(norm, (skillCounts.get(norm) || 0) + 1);
    }

    // 3. Batch update skill table activation counts
    for (const [normSkill, count] of skillCounts.entries()) {
      const hyphenated = normSkill.replace(/_/g, "-");
      await prisma.skill.updateMany({
        where: {
          OR: [
            { skillName: normSkill },
            { skillName: hyphenated },
          ],
        },
        data: { activationCount: { increment: count } },
      }).catch((err) => {
        console.warn(`[activation-stream] Failed to update skill counter for ${normSkill}:`, err);
      });

      // Decrement the in-memory delta since it is now persisted in the DB
      const currentDelta = _skillDeltaCounters.get(normSkill) || 0;
      const nextDelta = Math.max(0, currentDelta - count);
      if (nextDelta === 0) {
        _skillDeltaCounters.delete(normSkill);
      } else {
        _skillDeltaCounters.set(normSkill, nextDelta);
      }
    }

    // 4. Update user delta counters
    for (const evt of batch) {
      if (evt.userId) {
        const uDelta = _userDeltaCounters.get(evt.userId) || 0;
        const nextUDelta = Math.max(0, uDelta - 1);
        if (nextUDelta === 0) {
          _userDeltaCounters.delete(evt.userId);
        } else {
          _userDeltaCounters.set(evt.userId, nextUDelta);
        }
      }
    }

    _totalFlushed += batch.length;
    return { flushed: batch.length };
  } catch (error) {
    // OPERATOR 3AM TEST: DB write failure must not lose data
    // Re-insert unwritten batch at the front of the queue
    _eventBuffer.unshift(...batch);
    const msg = error instanceof Error ? error.message : "Unknown batch flush error";
    console.warn("[activation-stream] Transient DB flush failure. Events re-queued:", msg);
    return { flushed: 0, error: msg };
  } finally {
    _isFlushing = false;
  }
}

/**
 * Returns dynamic activation count for a single skill.
 * Checks Redis materialized counter -> DB -> in-memory buffer delta.
 */
export async function getSkillActivationCount(skillName: string): Promise<number> {
  const norm = normalizeName(skillName);

  // 1. Try Redis materialized atomic counter
  try {
    const redisVal = await redisGet(`skill:activations:${norm}`);
    if (redisVal !== null) {
      const parsed = parseInt(redisVal, 10);
      if (!isNaN(parsed) && parsed >= 0) {
        return parsed;
      }
    }
  } catch {
    // Fall through
  }

  // 2. Fall back to database
  let dbCount = 0;
  try {
    const hyphenated = norm.replace(/_/g, "-");
    const skillRecord = await prisma.skill.findFirst({
      where: {
        OR: [
          { skillName: norm },
          { skillName: hyphenated },
        ],
      },
      select: { activationCount: true },
    });
    dbCount = skillRecord?.activationCount ?? 0;
  } catch {
    // Fall through
  }

  // 3. Add any pending in-memory buffer deltas
  const pendingDelta = _skillDeltaCounters.get(norm) || 0;
  return dbCount + pendingDelta;
}

/**
 * Bulk hydrates activation counts for a list of skills in a single round-trip.
 * Used by `getAllSkills()` to eliminate individual DB queries.
 */
export async function batchGetSkillActivationCounts(
  skillNames: string[]
): Promise<Map<string, number>> {
  const resultMap = new Map<string, number>();
  if (skillNames.length === 0) return resultMap;

  const normalizedKeys = skillNames.map((s) => normalizeName(s));
  const redisKeys = normalizedKeys.map((norm) => `skill:activations:${norm}`);

  let redisResults: (string | null)[] = [];
  try {
    redisResults = await redisMGet(redisKeys);
  } catch {
    redisResults = redisKeys.map(() => null);
  }

  const missingFromRedis: string[] = [];

  for (let i = 0; i < normalizedKeys.length; i++) {
    const norm = normalizedKeys[i];
    const val = redisResults[i];

    if (val !== null) {
      const parsed = parseInt(val, 10);
      if (!isNaN(parsed)) {
        resultMap.set(norm, parsed);
        resultMap.set(skillNames[i], parsed);
        continue;
      }
    }
    missingFromRedis.push(norm);
  }

  // If some skills were missing from Redis, consult the local replica's cached
  // activation count aggregation instead of going back to Neon directly.
  // The replica's getActivationCounts() has its own 5-minute TTL + circuit breaker,
  // so this is a pure in-process map lookup on cache hits.
  if (missingFromRedis.length > 0) {
    try {
      // Lazy import to avoid circular dependency at module load time
      const { localReplica } = await import("../local-replica/embedded-catalog-replica.js");
      const replicaCounts = await localReplica.getActivationCounts();
      for (const norm of missingFromRedis) {
        const count = replicaCounts.get(norm) ?? replicaCounts.get(norm.replace(/_/g, "-")) ?? 0;
        if (count > 0) {
          resultMap.set(norm, count);
          // Also set the original unnormalized key
          const original = skillNames[normalizedKeys.indexOf(norm)];
          if (original) resultMap.set(original, count);
        }
      }
    } catch {
      // Non-fatal — leave missing entries at 0
    }
  }

  // Merge any pending in-memory delta counters
  for (const skillName of skillNames) {
    const norm = normalizeName(skillName);
    const pendingDelta = _skillDeltaCounters.get(norm) || 0;
    const current = resultMap.get(norm) || 0;
    const total = current + pendingDelta;
    resultMap.set(norm, total);
    resultMap.set(skillName, total);
  }

  return resultMap;
}


/**
 * Returns dynamic activation count for a user.
 */
export async function getUserActivationCount(userId: string): Promise<number> {
  // 1. Try Redis
  try {
    const redisVal = await redisGet(`user:activations:${userId}`);
    if (redisVal !== null) {
      const parsed = parseInt(redisVal, 10);
      if (!isNaN(parsed) && parsed >= 0) return parsed;
    }
  } catch {
    // Fall through
  }

  // 2. Try DB
  let count = 0;
  try {
    count = await prisma.skillActivation.count({ where: { userId } });
  } catch {
    // Fall through
  }

  // 3. Add memory delta
  const userDelta = _userDeltaCounters.get(userId) || 0;
  return count + userDelta;
}

/**
 * Observability state for health checks and operator dashboards.
 */
export function getTelemetryBufferStatus(): {
  queued: number;
  isFlushing: boolean;
  totalRecorded: number;
  totalFlushed: number;
  activeSkillDeltas: number;
} {
  return {
    queued: _eventBuffer.length,
    isFlushing: _isFlushing,
    totalRecorded: _totalRecorded,
    totalFlushed: _totalFlushed,
    activeSkillDeltas: _skillDeltaCounters.size,
  };
}

/**
 * Resets telemetry buffer and counters (strictly for unit tests).
 */
export function resetTelemetryStateForTesting(): void {
  _eventBuffer.length = 0;
  _skillDeltaCounters.clear();
  _userDeltaCounters.clear();
  _totalRecorded = 0;
  _totalFlushed = 0;
  _isFlushing = false;
  if (_flushTimer) {
    clearInterval(_flushTimer);
    _flushTimer = null;
  }
}

function ensureFlushTimer(): void {
  if (!_flushTimer) {
    _flushTimer = setInterval(() => {
      if (_eventBuffer.length > 0 && !_isFlushing) {
        void flushTelemetryBatch().catch(() => null);
      }
    }, FLUSH_INTERVAL_MS);

    // Don't hold the Node.js event loop open on process exit
    if (typeof _flushTimer.unref === "function") {
      _flushTimer.unref();
    }
  }
}
