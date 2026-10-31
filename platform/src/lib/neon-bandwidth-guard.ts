/**
 * SkillOS Labs Inc — Neon Bandwidth Budget Guard (FS-26 extension)
 *
 * Tracks estimated Neon PostgreSQL network transfer within the current billing
 * window and opens a circuit breaker BEFORE reaching plan limits.
 *
 * How it works:
 *   - Tracks query-level byte estimates (rough heuristics, not exact wire bytes).
 *   - When accumulated transfer approaches the soft limit (default 80% of plan),
 *     logs a WARN and switches LocalFirstReplicaManager to offline mode.
 *   - When transfer approaches the hard limit (default 95%), opens the circuit
 *     breaker completely and rejects all non-mutation Neon reads for 24 hours.
 *   - Mutation writes (INSERT/UPDATE/DELETE) are never blocked — only catalog reads.
 *
 * Heuristic byte estimates (conservative, errs on the side of caution):
 *   - skill.findMany (full catalog): 24 KB (54 skills × ~450 bytes each)
 *   - skillActivation.groupBy:        4 KB (54 rows × ~75 bytes each)
 *   - skill.count (health probe):     0.5 KB
 *   - contribution.findMany:          8 KB (avg)
 *   - SELECT 1 / SELECT NOW():        0.1 KB
 *
 * 3AM Test: `getBandwidthStatus()` is exposed via the /api/health admin endpoint
 * so on-call engineers can see exactly how close to the cap the system is.
 *
 * Successor Test: The DAILY_BUDGET_BYTES constant and SOFT/HARD thresholds are
 * clearly documented and can be raised by editing two constants when upgrading plans.
 */

// ─── Plan Constants (update when you upgrade Neon plan) ──────────────────────

/** Neon Free Plan: 5 GB / month = ~166 MB/day */
const MONTHLY_BUDGET_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB
const DAILY_BUDGET_BYTES = Math.floor(MONTHLY_BUDGET_BYTES / 30); // ~170 MB/day

/** Override via env var for paid plans, e.g. NEON_MONTHLY_BUDGET_GB=25 */
const effectiveMonthlyBudget = process.env.NEON_MONTHLY_BUDGET_GB
  ? parseInt(process.env.NEON_MONTHLY_BUDGET_GB, 10) * 1024 * 1024 * 1024
  : MONTHLY_BUDGET_BYTES;
const effectiveDailyBudget = process.env.NEON_DAILY_BUDGET_MB
  ? parseInt(process.env.NEON_DAILY_BUDGET_MB, 10) * 1024 * 1024
  : Math.floor(effectiveMonthlyBudget / 30);

const SOFT_LIMIT_RATIO = 0.80; // 80% → warn + switch replica to offline mode
const HARD_LIMIT_RATIO = 0.95; // 95% → circuit open, block all reads

// ─── Per-query estimated byte costs ──────────────────────────────────────────
export const NEON_QUERY_COST: Record<string, number> = {
  "skill.findMany.catalog":     24 * 1024,  // Full catalog scan
  "skill.findMany.single":       1 * 1024,  // Single skill lookup
  "skillActivation.groupBy":     4 * 1024,  // Aggregation
  "skill.count":                   512,      // Simple count
  "prisma.SELECT1":                100,      // Health probe
  "contribution.findMany":       8 * 1024,  // Contribution records
  "skillActivation.createMany":  2 * 1024,  // Flush write (counted, not blocked)
  "skill.update":                  512,      // Governance write
  "default":                     2 * 1024,  // Unknown query fallback
} as const;

// ─── State ────────────────────────────────────────────────────────────────────

interface BandwidthWindow {
  windowStart: number; // Unix ms
  accumulatedBytes: number;
  queryCount: number;
  softLimitHit: boolean;
  hardLimitHit: boolean;
  hardLimitOpenUntil: number; // Unix ms (0 = not open)
}

const state: BandwidthWindow = {
  windowStart: Date.now(),
  accumulatedBytes: 0,
  queryCount: 0,
  softLimitHit: false,
  hardLimitHit: false,
  hardLimitOpenUntil: 0,
};

const WINDOW_MS = 24 * 60 * 60 * 1000; // 24-hour rolling window

function resetWindowIfStale(): void {
  if (Date.now() - state.windowStart > WINDOW_MS) {
    state.windowStart = Date.now();
    state.accumulatedBytes = 0;
    state.queryCount = 0;
    state.softLimitHit = false;
    state.hardLimitHit = false;
    // Don't reset hardLimitOpenUntil — let it expire naturally
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Call this before every Neon read query to:
 *   1. Check if the hard limit circuit is open (returns false → skip query)
 *   2. Accumulate the estimated byte cost
 *   3. Log warnings as thresholds are crossed
 *
 * Mutation queries (writes) should pass `isMutation: true` — they are always
 * allowed but still counted for telemetry.
 */
export function trackNeonQuery(
  queryType: keyof typeof NEON_QUERY_COST | string,
  isMutation = false
): boolean {
  resetWindowIfStale();

  // Hard limit circuit — block reads, allow writes
  if (!isMutation && state.hardLimitOpenUntil > Date.now()) {
    return false; // Caller should skip this query
  }

  const cost = NEON_QUERY_COST[queryType] ?? NEON_QUERY_COST["default"];
  state.accumulatedBytes += cost;
  state.queryCount++;

  const softThreshold = effectiveDailyBudget * SOFT_LIMIT_RATIO;
  const hardThreshold = effectiveDailyBudget * HARD_LIMIT_RATIO;

  if (!state.softLimitHit && state.accumulatedBytes >= softThreshold) {
    state.softLimitHit = true;
    console.warn(
      `[neon-bandwidth-guard] SOFT LIMIT reached: ~${(state.accumulatedBytes / 1024 / 1024).toFixed(1)} MB ` +
      `estimated today (${Math.round(SOFT_LIMIT_RATIO * 100)}% of ${(effectiveDailyBudget / 1024 / 1024).toFixed(0)} MB daily budget). ` +
      `Setting LOCAL_REPLICA_OFFLINE=true to shield remaining catalog reads.`
    );
    // Signal LocalFirstReplicaManager to stop hitting Neon for catalog reads
    process.env.LOCAL_REPLICA_OFFLINE = "true";
  }

  if (!state.hardLimitHit && state.accumulatedBytes >= hardThreshold) {
    state.hardLimitHit = true;
    const openUntil = Date.now() + 6 * 60 * 60 * 1000; // 6-hour circuit open
    state.hardLimitOpenUntil = openUntil;
    console.error(
      `[neon-bandwidth-guard] HARD LIMIT reached: ~${(state.accumulatedBytes / 1024 / 1024).toFixed(1)} MB ` +
      `estimated today (${Math.round(HARD_LIMIT_RATIO * 100)}% of ${(effectiveDailyBudget / 1024 / 1024).toFixed(0)} MB daily budget). ` +
      `All non-mutation Neon reads blocked for 6 hours. ` +
      `Upgrade plan or wait for window reset at ${new Date(state.windowStart + WINDOW_MS).toISOString()}.`
    );
  }

  return true; // Query is allowed
}

/**
 * Returns current bandwidth status — exposed via /api/health for admin on-call.
 */
export function getBandwidthStatus(): {
  accumulatedBytes: number;
  accumulatedMB: number;
  dailyBudgetMB: number;
  usagePercent: number;
  queryCount: number;
  softLimitHit: boolean;
  hardLimitHit: boolean;
  hardLimitOpenUntil: string | null;
  windowStart: string;
  windowResetAt: string;
} {
  resetWindowIfStale();
  return {
    accumulatedBytes: state.accumulatedBytes,
    accumulatedMB: parseFloat((state.accumulatedBytes / 1024 / 1024).toFixed(4)),
    dailyBudgetMB: parseFloat((effectiveDailyBudget / 1024 / 1024).toFixed(0)),
    usagePercent: parseFloat(((state.accumulatedBytes / effectiveDailyBudget) * 100).toFixed(1)),
    queryCount: state.queryCount,
    softLimitHit: state.softLimitHit,
    hardLimitHit: state.hardLimitHit,
    hardLimitOpenUntil: state.hardLimitOpenUntil > 0
      ? new Date(state.hardLimitOpenUntil).toISOString()
      : null,
    windowStart: new Date(state.windowStart).toISOString(),
    windowResetAt: new Date(state.windowStart + WINDOW_MS).toISOString(),
  };
}

/**
 * Reset state — used in tests only.
 */
export function _resetBandwidthGuardForTests(): void {
  state.windowStart = Date.now();
  state.accumulatedBytes = 0;
  state.queryCount = 0;
  state.softLimitHit = false;
  state.hardLimitHit = false;
  state.hardLimitOpenUntil = 0;
  delete process.env.LOCAL_REPLICA_OFFLINE;
}
