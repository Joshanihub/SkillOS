/**
 * SkillOS Labs Inc Platform — Rate Limiting Engine (REPAIR 10B / REPAIR 20)
 *
 * Implements a bounded process-local sliding window rate limiter for edge and Node.js runtimes.
 * It is best-effort protection within one warm process, not a distributed quota or a global
 * security boundary. Horizontally scaled deployments need a shared rate-limit store.
 *
 * Features:
 * - Sliding-window timestamp log algorithm
 * - Standard X-RateLimit-* response headers
 * - Standard HTTP 429 payload with RULE 7 SCREAMING_SNAKE_CASE error contract
 * - Memory-safe: LRU eviction cap and automatic TTL garbage collection
 * - Zero external dependency for local and single-process deployments
 */

import { NextResponse } from "next/server";

export interface RateLimitOptions {
  /** Maximum allowed requests within the time window. Default: 60 */
  limit?: number;
  /** Window size in milliseconds. Default: 60,000 (1 minute) */
  windowMs?: number;
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number; // Unix timestamp in ms
  retryAfter: number; // Seconds until quota resets
}

interface BucketEntry {
  timestamps: number[];
  lastAccessed: number;
}

// Memory safety constraints
const MAX_TRACKED_KEYS = 10_000;
const GC_INTERVAL_MS = 30_000;

class MemoryRateLimiter {
  private buckets = new Map<string, BucketEntry>();
  private lastGc = Date.now();

  /**
   * Evaluates if a request identified by `key` is within the rate limit.
   */
  check(key: string, options: RateLimitOptions = {}): RateLimitResult {
    const limit = options.limit ?? 60;
    const windowMs = options.windowMs ?? 60_000;
    const now = Date.now();

    this.runGarbageCollection(now, windowMs);

    // Evict oldest if map size exceeds capacity
    if (this.buckets.size >= MAX_TRACKED_KEYS && !this.buckets.has(key)) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey) this.buckets.delete(oldestKey);
    }

    let entry = this.buckets.get(key);
    if (!entry) {
      entry = { timestamps: [], lastAccessed: now };
      this.buckets.set(key, entry);
    }

    entry.lastAccessed = now;

    // Filter out timestamps outside current sliding window
    const windowStart = now - windowMs;
    entry.timestamps = entry.timestamps.filter((ts) => ts > windowStart);

    const currentUsage = entry.timestamps.length;
    const resetTime = entry.timestamps.length > 0
      ? entry.timestamps[0] + windowMs
      : now + windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetTime - now) / 1000));

    if (currentUsage >= limit) {
      return {
        success: false,
        limit,
        remaining: 0,
        reset: resetTime,
        retryAfter: retryAfterSeconds,
      };
    }

    // Record this request
    entry.timestamps.push(now);

    return {
      success: true,
      limit,
      remaining: Math.max(0, limit - entry.timestamps.length),
      reset: resetTime,
      retryAfter: 0,
    };
  }

  /**
   * Routine garbage collector to reclaim inactive bucket memory.
   */
  private runGarbageCollection(now: number, windowMs: number): void {
    if (now - this.lastGc < GC_INTERVAL_MS) return;
    this.lastGc = now;

    for (const [key, entry] of this.buckets.entries()) {
      if (now - entry.lastAccessed > windowMs * 2) {
        this.buckets.delete(key);
      }
    }
  }

  /**
   * Reset store (used in test suites).
   */
  reset(): void {
    this.buckets.clear();
    this.lastGc = Date.now();
  }
}

// Global instance for runtime lifecycle
const globalLimiter = new MemoryRateLimiter();

/**
 * Check rate limit for an identifier (e.g. IP address, API key, or user ID).
 */
export function checkRateLimit(key: string, options?: RateLimitOptions): RateLimitResult {
  return globalLimiter.check(key, options);
}

/**
 * Constructs standard rate limit HTTP headers.
 */
export function getRateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.reset / 1000)),
  };

  if (!result.success) {
    headers["Retry-After"] = String(result.retryAfter);
  }

  return headers;
}

/**
 * Generates standardized HTTP 429 response adhering to RULE 7.
 */
export function createRateLimitExceededResponse(result: RateLimitResult): NextResponse {
  return NextResponse.json(
    {
      error: "Too many requests. Rate limit exceeded, please try again later.",
      code: "RATE_LIMIT_EXCEEDED",
    },
    {
      status: 429,
      headers: getRateLimitHeaders(result),
    }
  );
}

/**
 * Test helper to reset internal storage.
 */
export function _resetRateLimiter(): void {
  globalLimiter.reset();
}
