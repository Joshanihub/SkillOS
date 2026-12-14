/**
 * SkillOS Labs Inc — Database Circuit Breaker
 *
 * Implements the Circuit Breaker pattern to prevent request storms when the database
 * is unreachable or over quota. Three states: CLOSED (normal), OPEN (failing fast),
 * HALF_OPEN (probing for recovery).
 *
 * Design:
 * - Opens circuit after N consecutive failures (default 5)
 * - Stays open for cooldown period (default 30s)
 * - Probes with single request in HALF_OPEN state
 * - Classifies Prisma/Postgres errors into actionable codes
 * - Never retries quota errors in a loop (immediate circuit open)
 *
 * Rationale: Production Neon database exhausted free tier quota from repeated
 * connection attempts. This circuit breaker prevents cascading failures and
 * gives the database time to recover.
 */

import { Prisma } from "@prisma/client";

export enum CircuitState {
  CLOSED = "CLOSED", // Normal operation
  OPEN = "OPEN", // Failing fast, not calling DB
  HALF_OPEN = "HALF_OPEN", // Testing if DB recovered
}

export enum DbErrorCode {
  DB_UNREACHABLE = "DB_UNREACHABLE",
  DB_QUOTA_EXCEEDED = "DB_QUOTA_EXCEEDED",
  DB_TIMEOUT = "DB_TIMEOUT",
  RATE_LIMITED = "RATE_LIMITED",
  UNKNOWN = "UNKNOWN",
}

export interface CircuitBreakerConfig {
  failureThreshold: number; // Failures before opening circuit
  cooldownMs: number; // Time to wait before probing in HALF_OPEN
  timeWindowMs: number; // Time window for counting failures
}

const DEFAULT_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 5,
  cooldownMs: 30_000, // 30 seconds
  timeWindowMs: 10_000, // 10 seconds
};

export class CircuitBreakerOpenError extends Error {
  constructor(
    public readonly lastError: string,
    public readonly openedAt: Date
  ) {
    super(`Circuit breaker is OPEN. Last error: ${lastError}`);
    this.name = "CircuitBreakerOpenError";
  }
}

export class CircuitBreaker {
  private state: CircuitState = CircuitState.CLOSED;
  private failureCount = 0;
  private lastFailureTime: number | null = null;
  private openedAt: number | null = null;
  private lastError: string | null = null;
  private successCount = 0;

  constructor(private config: CircuitBreakerConfig = DEFAULT_CONFIG) {}

  /**
   * Execute a database operation through the circuit breaker
   */
  async execute<T>(
    operation: () => Promise<T>,
    operationType = "db-query"
  ): Promise<T> {
    // Check current state
    if (this.state === CircuitState.OPEN) {
      // Check if cooldown period has passed
      if (
        this.openedAt &&
        Date.now() - this.openedAt >= this.config.cooldownMs
      ) {
        console.log(
          `[Circuit Breaker] Transitioning from OPEN to HALF_OPEN (cooldown expired)`
        );
        this.state = CircuitState.HALF_OPEN;
      } else {
        // Still in cooldown, fail fast
        throw new CircuitBreakerOpenError(
          this.lastError || "Unknown error",
          new Date(this.openedAt || Date.now())
        );
      }
    }

    try {
      const result = await operation();

      // Success — handle state transition
      this.onSuccess();
      return result;
    } catch (error) {
      // Failure — classify and handle
      const classification = this.classifyError(error);
      this.onFailure(classification, operationType);
      throw error;
    }
  }

  /**
   * Classify Prisma/Postgres errors into actionable codes
   */
  classifyError(error: unknown): DbErrorCode {
    if (!error) return DbErrorCode.UNKNOWN;

    const errorMessage = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();

    // Quota errors — immediate circuit open, never retry
    if (
      errorMessage.includes("quota") ||
      errorMessage.includes("billing") ||
      errorMessage.includes("suspended") ||
      errorMessage.includes("project is disabled") ||
      errorMessage.includes("plan limit exceeded")
    ) {
      return DbErrorCode.DB_QUOTA_EXCEEDED;
    }

    // Prisma-specific errors
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      // P1001: Can't reach database server; P1017: Server closed the connection
      if (error.code === "P1001" || error.code === "P1017") return DbErrorCode.DB_UNREACHABLE;

      // P1008: Operations timed out; P2024: Connection pool timeout
      if (error.code === "P1008" || error.code === "P2024") return DbErrorCode.DB_TIMEOUT;
    }

    if (error instanceof Prisma.PrismaClientInitializationError) {
      return DbErrorCode.DB_UNREACHABLE;
    }

    if (error instanceof Prisma.PrismaClientRustPanicError) {
      return DbErrorCode.UNKNOWN;
    }

    // Connection errors (including Neon/PgBouncer closed connections)
    if (
      errorMessage.includes("econnrefused") ||
      errorMessage.includes("enotfound") ||
      errorMessage.includes("connection refused") ||
      errorMessage.includes("connection reset") ||
      errorMessage.includes("connection closed") ||
      errorMessage.includes("server has closed the connection") ||
      errorMessage.includes("kind: closed") ||
      errorMessage.includes("enetunreach") ||
      errorMessage.includes("etimedout")
    ) {
      return DbErrorCode.DB_UNREACHABLE;
    }

    // Timeout errors
    if (
      errorMessage.includes("timeout") ||
      errorMessage.includes("timed out")
    ) {
      return DbErrorCode.DB_TIMEOUT;
    }

    // Rate limiting
    if (
      errorMessage.includes("rate limit") ||
      errorMessage.includes("too many requests") ||
      errorMessage.includes("throttled")
    ) {
      return DbErrorCode.RATE_LIMITED;
    }

    return DbErrorCode.UNKNOWN;
  }

  /**
   * Handle successful operation
   */
  private onSuccess(): void {
    if (this.state === CircuitState.HALF_OPEN) {
      console.log(
        `[Circuit Breaker] Probe succeeded, transitioning from HALF_OPEN to CLOSED`
      );
      this.reset();
    } else if (this.state === CircuitState.CLOSED) {
      // Increment success count, decay failure count
      this.successCount++;
      if (this.successCount >= 3 && this.failureCount > 0) {
        this.failureCount = Math.max(0, this.failureCount - 1);
        this.successCount = 0;
      }
    }
  }

  /**
   * Handle failed operation
   */
  private onFailure(classification: DbErrorCode, operationType: string): void {
    const now = Date.now();
    this.lastError = classification;

    // Quota errors immediately open the circuit
    if (classification === DbErrorCode.DB_QUOTA_EXCEEDED) {
      console.error(
        `[Circuit Breaker] Quota exceeded detected, opening circuit immediately`
      );
      this.openCircuit();
      return;
    }

    // Reset failure window if too much time passed
    if (
      this.lastFailureTime &&
      now - this.lastFailureTime > this.config.timeWindowMs
    ) {
      this.failureCount = 0;
    }

    this.failureCount++;
    this.lastFailureTime = now;
    this.successCount = 0;

    console.warn(
      `[Circuit Breaker] Failure ${this.failureCount}/${this.config.failureThreshold} (${classification}) in ${operationType}`
    );

    // Check if we should open the circuit
    if (this.state === CircuitState.HALF_OPEN) {
      // Probe failed, go back to OPEN
      console.error(
        `[Circuit Breaker] Probe failed (${classification}), returning to OPEN state`
      );
      this.openCircuit();
    } else if (this.failureCount >= this.config.failureThreshold) {
      // Threshold exceeded, open circuit
      console.error(
        `[Circuit Breaker] Failure threshold exceeded (${this.failureCount}/${this.config.failureThreshold}), opening circuit`
      );
      this.openCircuit();
    }
  }

  /**
   * Open the circuit (start failing fast)
   */
  private openCircuit(): void {
    this.state = CircuitState.OPEN;
    this.openedAt = Date.now();
    console.error(
      `[Circuit Breaker] Circuit OPEN at ${new Date(this.openedAt).toISOString()}, will probe in ${this.config.cooldownMs}ms`
    );
  }

  /**
   * Reset the circuit breaker to CLOSED state
   */
  reset(): void {
    this.state = CircuitState.CLOSED;
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    this.openedAt = null;
    this.lastError = null;
    console.log(`[Circuit Breaker] Reset to CLOSED state`);
  }

  /**
   * Get current circuit state
   */
  getState(): CircuitState {
    return this.state;
  }

  /**
   * Get last error classification
   */
  getLastError(): string | null {
    return this.lastError;
  }

  /**
   * Get statistics for monitoring
   */
  getStats() {
    return {
      state: this.state,
      failureCount: this.failureCount,
      successCount: this.successCount,
      lastError: this.lastError,
      openedAt: this.openedAt ? new Date(this.openedAt).toISOString() : null,
      timeUntilProbe:
        this.state === CircuitState.OPEN && this.openedAt
          ? Math.max(0, this.config.cooldownMs - (Date.now() - this.openedAt))
          : null,
    };
  }
}

// Singleton instance
let circuitBreakerInstance: CircuitBreaker | null = null;

export function getCircuitBreaker(): CircuitBreaker {
  if (!circuitBreakerInstance) {
    circuitBreakerInstance = new CircuitBreaker();
  }
  return circuitBreakerInstance;
}

/**
 * Convenience wrapper for wrapping Prisma operations
 */
export async function withCircuitBreaker<T>(
  operation: () => Promise<T>,
  operationType?: string
): Promise<T> {
  const breaker = getCircuitBreaker();
  return breaker.execute(operation, operationType);
}
