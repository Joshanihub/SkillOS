/**
 * SkillOS Labs Inc — Multi-Region Read Replica Router & Causal LSN Gate (FS-34 & FS-35)
 *
 * Implements latency-optimized distributed database routing across Neon Serverless read replicas:
 * 1. Write Delegation: All write mutations (INSERT/UPDATE/DELETE/DDL) are strictly routed to the Primary compute instance (e.g. ap-southeast-1).
 * 2. Geo/Latency Read Routing: Directs read queries to the geographically closest Neon read replica.
 * 3. PostgreSQL WAL Log Sequence Number (LSN) Causal Consistency Gate (FS-35):
 *    - Tracks commit LSNs (pg_current_wal_lsn) per write transaction.
 *    - Unlocks regional replica reads immediately once the replica replays past the session's commit LSN (pg_last_wal_replay_lsn >= commit_lsn), eliminating arbitrary time waits.
 *    - Falls back to Primary if the regional replica is lagging behind the causal commit point.
 * 4. Read-Your-Own-Writes (RYOW) Fallback: When LSN tracking is not available, uses bounded time-window pinning (default 2000ms).
 * 5. Resilient Fallback: If a regional replica fails or is over quota, gracefully falls back to Primary, and then to the Embedded In-Memory Catalog Replica.
 * 6. Regional Health Telemetry: Exposes per-region query volume, replayed LSN, and circuit-breaker status.
 */

import { CircuitBreaker, CircuitState, DbErrorCode, getCircuitBreaker } from "./db-circuit-breaker";
import { LocalFirstReplicaManager } from "./local-replica/embedded-catalog-replica";

export type SupportedCloudRegion = 
  | "ap-southeast-1" // Singapore (Primary default)
  | "us-east-1"      // N. Virginia
  | "us-west-2"      // Oregon
  | "eu-central-1"   // Frankfurt
  | "ap-northeast-1" // Tokyo
  | "sa-east-1";     // São Paulo

export interface RegionalReplicaConfig {
  region: SupportedCloudRegion;
  url: string;
  isPrimary?: boolean;
  priority?: number;
}

export interface MultiRegionRouterOptions {
  primaryUrl: string;
  replicas?: RegionalReplicaConfig[];
  ryowWindowMs?: number; // Read-Your-Own-Writes consistency fallback window (ms)
}

export interface RoutingDecision {
  targetRegion: SupportedCloudRegion;
  isPrimary: boolean;
  isRyowPinned: boolean;
  reason: 
    | "write_operation" 
    | "causal_lsn_satisfied"
    | "causal_lsn_lag"
    | "ryow_session_window" 
    | "geo_nearest" 
    | "replica_fallback" 
    | "default_primary";
  requiredLsn?: string;
  replayedLsn?: string;
}

export interface RegionTelemetrySnapshot {
  region: SupportedCloudRegion;
  isPrimary: boolean;
  readQueries: number;
  writeQueries: number;
  lastReplayedLsn: string | null;
  circuitBreakerState: CircuitState;
  lastError: string | null;
}

/**
 * Parses a PostgreSQL Log Sequence Number (LSN) string (e.g. "0/16B3748" or "16/B3748")
 * into a monotonic 64-bit BigInt for strict linear comparison.
 */
export function parseLsn(lsn: string): bigint {
  if (!lsn || typeof lsn !== "string") return 0n;
  const parts = lsn.trim().split("/");
  if (parts.length !== 2) return 0n;
  try {
    const high = BigInt(`0x${parts[0]}`);
    const low = BigInt(`0x${parts[1]}`);
    return (high << 32n) | low;
  } catch {
    return 0n;
  }
}

/**
 * Formats a 64-bit BigInt back into standard PostgreSQL LSN hex notation "X/Y".
 */
export function formatLsn(lsn: bigint): string {
  if (lsn <= 0n) return "0/0";
  const high = (lsn >> 32n).toString(16).toUpperCase();
  const low = (lsn & 0xFFFFFFFFn).toString(16).toUpperCase();
  return `${high}/${low}`;
}

/**
 * Compares two PostgreSQL LSN strings.
 * Returns >0 if a > b, <0 if a < b, and 0 if equal.
 */
export function compareLsn(a: string, b: string): number {
  const valA = parseLsn(a);
  const valB = parseLsn(b);
  if (valA > valB) return 1;
  if (valA < valB) return -1;
  return 0;
}

export class MultiRegionDatabaseRouter {
  private static instance: MultiRegionDatabaseRouter | null = null;
  private readonly primaryRegion: SupportedCloudRegion = "ap-southeast-1";
  private readonly primaryUrl: string;
  private readonly replicas: Map<SupportedCloudRegion, string> = new Map();
  private readonly ryowWindowMs: number;
  
  // Session write tracking: sessionId -> timestamp of last write
  private readonly sessionWriteTimestamps: Map<string, number> = new Map();

  // FS-35 Causal LSN Tracking: sessionId -> last commit LSN
  private readonly sessionCommitLsns: Map<string, string> = new Map();

  // Regional replica replay positions: region -> last known replayed LSN
  private readonly replicaReplayPositions: Map<SupportedCloudRegion, string> = new Map();
  
  // Circuit breaker per region
  private readonly regionBreakers: Map<SupportedCloudRegion, CircuitBreaker> = new Map();

  // Regional metrics
  private readonly metrics: Map<SupportedCloudRegion, { reads: number; writes: number; errors: number }> = new Map();

  constructor(options?: Partial<MultiRegionRouterOptions>) {
    this.primaryUrl = options?.primaryUrl || process.env.DATABASE_URL || "";
    this.ryowWindowMs = options?.ryowWindowMs ?? 2000;

    // Initialize primary breaker & metrics
    this.regionBreakers.set(this.primaryRegion, getCircuitBreaker());
    this.metrics.set(this.primaryRegion, { reads: 0, writes: 0, errors: 0 });

    // Parse replicas from config or env: READ_REPLICA_URLS="us-east-1=postgres://...,eu-central-1=postgres://..."
    if (options?.replicas) {
      for (const rep of options.replicas) {
        this.registerReplica(rep.region, rep.url);
      }
    } else if (process.env.READ_REPLICA_URLS) {
      this.parseReplicasFromEnv(process.env.READ_REPLICA_URLS);
    }
  }

  public static getInstance(options?: Partial<MultiRegionRouterOptions>): MultiRegionDatabaseRouter {
    if (!MultiRegionDatabaseRouter.instance) {
      MultiRegionDatabaseRouter.instance = new MultiRegionDatabaseRouter(options);
    }
    return MultiRegionDatabaseRouter.instance;
  }

  public static resetInstance(): void {
    MultiRegionDatabaseRouter.instance = null;
  }

  public registerReplica(region: SupportedCloudRegion, url: string): void {
    if (!url || region === this.primaryRegion) return;
    this.replicas.set(region, url);
    if (!this.regionBreakers.has(region)) {
      this.regionBreakers.set(region, new CircuitBreaker({ failureThreshold: 3, cooldownMs: 15_000, timeWindowMs: 5_000 }));
    }
    if (!this.metrics.has(region)) {
      this.metrics.set(region, { reads: 0, writes: 0, errors: 0 });
    }
  }

  private parseReplicasFromEnv(envStr: string): void {
    const parts = envStr.split(",");
    for (const part of parts) {
      const [reg, url] = part.split("=").map((s) => s.trim());
      if (reg && url) {
        this.registerReplica(reg as SupportedCloudRegion, url);
      }
    }
  }

  /**
   * Records a completed mutation by a session to enforce causal consistency and RYOW.
   * Optionally records the PostgreSQL WAL commit LSN (e.g. "0/16B3748").
   */
  public recordWrite(sessionId: string, commitLsn?: string): void {
    if (!sessionId) return;
    this.sessionWriteTimestamps.set(sessionId, Date.now());
    
    if (commitLsn) {
      this.sessionCommitLsns.set(sessionId, commitLsn);
    }

    // Prune stale entries (> 10x window)
    if (this.sessionWriteTimestamps.size > 5000) {
      const cutoff = Date.now() - (this.ryowWindowMs * 10);
      for (const [key, ts] of this.sessionWriteTimestamps.entries()) {
        if (ts < cutoff) {
          this.sessionWriteTimestamps.delete(key);
          this.sessionCommitLsns.delete(key);
        }
      }
    }
  }

  /**
   * Updates the known WAL replay position for a regional read replica.
   */
  public recordReplicaReplayPosition(region: SupportedCloudRegion, replayLsn: string): void {
    if (!region || !replayLsn) return;
    this.replicaReplayPositions.set(region, replayLsn);
  }

  /**
   * Evaluates whether a regional replica has replayed past the required LSN.
   */
  public isReplicaCaughtUp(region: SupportedCloudRegion, requiredLsn: string): boolean {
    const replayed = this.replicaReplayPositions.get(region);
    if (!replayed) return false;
    return compareLsn(replayed, requiredLsn) >= 0;
  }

  /**
   * Resolves nearest supported cloud region based on incoming request metadata.
   */
  public resolveClientRegion(countryCode?: string | null, requestedRegion?: string | null): SupportedCloudRegion {
    if (requestedRegion && (this.replicas.has(requestedRegion as SupportedCloudRegion) || requestedRegion === this.primaryRegion)) {
      return requestedRegion as SupportedCloudRegion;
    }

    if (!countryCode) return this.primaryRegion;

    const cc = countryCode.toUpperCase();
    
    // North America -> us-east-1
    if (["US", "CA", "MX"].includes(cc)) {
      return this.replicas.has("us-east-1") ? "us-east-1" : this.primaryRegion;
    }

    // Europe & UK -> eu-central-1
    if (["DE", "FR", "GB", "NL", "IE", "SE", "CH", "PL", "ES", "IT"].includes(cc)) {
      return this.replicas.has("eu-central-1") ? "eu-central-1" : this.primaryRegion;
    }

    // East Asia -> ap-northeast-1
    if (["JP", "KR", "TW"].includes(cc)) {
      return this.replicas.has("ap-northeast-1") ? "ap-northeast-1" : this.primaryRegion;
    }

    // South America -> sa-east-1
    if (["BR", "AR", "CL", "CO"].includes(cc)) {
      return this.replicas.has("sa-east-1") ? "sa-east-1" : this.primaryRegion;
    }

    // Default to primary (Singapore / ap-southeast-1)
    return this.primaryRegion;
  }

  /**
   * Computes the deterministic routing decision for an operation, prioritizing
   * FS-35 WAL LSN causal verification over blind time-window pinning.
   */
  public routeOperation(params: {
    operationType: "read" | "write";
    sessionId?: string | null;
    countryCode?: string | null;
    requestedRegion?: string | null;
    requiredLsn?: string | null;
  }): RoutingDecision {
    const { operationType, sessionId, countryCode, requestedRegion } = params;

    // 1. All writes go directly to primary
    if (operationType === "write") {
      const metric = this.metrics.get(this.primaryRegion)!;
      metric.writes++;
      return {
        targetRegion: this.primaryRegion,
        isPrimary: true,
        isRyowPinned: false,
        reason: "write_operation",
      };
    }

    const effectiveLsn = params.requiredLsn || (sessionId ? this.sessionCommitLsns.get(sessionId) : undefined);
    const targetRegion = this.resolveClientRegion(countryCode, requestedRegion);
    const isTargetReplica = targetRegion !== this.primaryRegion && this.replicas.has(targetRegion);
    const targetBreaker = this.regionBreakers.get(targetRegion);
    const isTargetHealthy = targetBreaker && targetBreaker.getState() !== CircuitState.OPEN;

    // 2. FS-35: Causal LSN Gate
    if (effectiveLsn && isTargetReplica && isTargetHealthy) {
      const replayedLsn = this.replicaReplayPositions.get(targetRegion);
      if (replayedLsn && compareLsn(replayedLsn, effectiveLsn) >= 0) {
        // Causal consistency satisfied! Replica is caught up.
        const metric = this.metrics.get(targetRegion)!;
        metric.reads++;
        return {
          targetRegion,
          isPrimary: false,
          isRyowPinned: false,
          reason: "causal_lsn_satisfied",
          requiredLsn: effectiveLsn,
          replayedLsn,
        };
      } else {
        // Replica is lagging behind commit point; route to Primary to guarantee consistency
        const metric = this.metrics.get(this.primaryRegion)!;
        metric.reads++;
        return {
          targetRegion: this.primaryRegion,
          isPrimary: true,
          isRyowPinned: true,
          reason: "causal_lsn_lag",
          requiredLsn: effectiveLsn,
          replayedLsn,
        };
      }
    }

    // 3. Fallback: Read-Your-Own-Writes (RYOW) Time-Window Pinning
    if (sessionId) {
      const lastWrite = this.sessionWriteTimestamps.get(sessionId);
      if (lastWrite && Date.now() - lastWrite < this.ryowWindowMs) {
        const metric = this.metrics.get(this.primaryRegion)!;
        metric.reads++;
        return {
          targetRegion: this.primaryRegion,
          isPrimary: true,
          isRyowPinned: true,
          reason: "ryow_session_window",
        };
      }
    }

    // 4. Standard Geo Read Routing
    if (isTargetReplica && isTargetHealthy) {
      const metric = this.metrics.get(targetRegion)!;
      metric.reads++;
      return {
        targetRegion,
        isPrimary: false,
        isRyowPinned: false,
        reason: "geo_nearest",
      };
    }

    // 5. Default / Fallback to Primary
    const primaryMetric = this.metrics.get(this.primaryRegion)!;
    primaryMetric.reads++;
    return {
      targetRegion: this.primaryRegion,
      isPrimary: true,
      isRyowPinned: false,
      reason: targetRegion !== this.primaryRegion ? "replica_fallback" : "default_primary",
    };
  }

  /**
   * Executes a database query against the routed target endpoint.
   * If the replica fails, automatically retries on Primary, and falls back to Embedded Replica.
   */
  public async executeRouted<T>(
    params: {
      operationType: "read" | "write";
      sessionId?: string | null;
      countryCode?: string | null;
      fallbackToReplicaCache?: boolean;
      requiredLsn?: string | null;
    },
    fn: (endpointUrl: string, targetRegion: SupportedCloudRegion) => Promise<T>
  ): Promise<T> {
    const decision = this.routeOperation(params);
    const targetUrl = decision.isPrimary 
      ? this.primaryUrl 
      : (this.replicas.get(decision.targetRegion) || this.primaryUrl);

    const breaker = this.regionBreakers.get(decision.targetRegion) || this.regionBreakers.get(this.primaryRegion)!;

    try {
      return await breaker.execute(() => fn(targetUrl, decision.targetRegion), `db-${decision.targetRegion}`);
    } catch (err) {
      // If a replica read failed, fail over to primary
      if (!decision.isPrimary) {
        console.warn(`[MultiRegionRouter] Replica ${decision.targetRegion} failed. Failing over to Primary.`);
        const primaryBreaker = this.regionBreakers.get(this.primaryRegion)!;
        try {
          return await primaryBreaker.execute(() => fn(this.primaryUrl, this.primaryRegion), "db-primary-fallback");
        } catch (primaryErr) {
          if (params.fallbackToReplicaCache && params.operationType === "read") {
            console.warn(`[MultiRegionRouter] Primary also failed. Serving from embedded catalog replica.`);
            const local = LocalFirstReplicaManager.getInstance();
            return (await local.getSkills()) as unknown as T;
          }
          throw primaryErr;
        }
      }

      // If primary failed on a read and cache fallback is enabled
      if (params.fallbackToReplicaCache && params.operationType === "read") {
        console.warn(`[MultiRegionRouter] Primary failed on read query. Serving from embedded catalog replica.`);
        const local = LocalFirstReplicaManager.getInstance();
        return (await local.getSkills()) as unknown as T;
      }

      throw err;
    }
  }

  /**
   * Returns telemetry snapshots across all configured regions.
   */
  public getTelemetry(): RegionTelemetrySnapshot[] {
    const snapshots: RegionTelemetrySnapshot[] = [];
    
    // Primary
    const primaryMetric = this.metrics.get(this.primaryRegion)!;
    const primaryBreaker = this.regionBreakers.get(this.primaryRegion)!;
    snapshots.push({
      region: this.primaryRegion,
      isPrimary: true,
      readQueries: primaryMetric.reads,
      writeQueries: primaryMetric.writes,
      lastReplayedLsn: null,
      circuitBreakerState: primaryBreaker.getState(),
      lastError: primaryBreaker.getLastError(),
    });

    // Replicas
    for (const [region] of this.replicas.entries()) {
      const metric = this.metrics.get(region) || { reads: 0, writes: 0, errors: 0 };
      const breaker = this.regionBreakers.get(region);
      snapshots.push({
        region,
        isPrimary: false,
        readQueries: metric.reads,
        writeQueries: metric.writes,
        lastReplayedLsn: this.replicaReplayPositions.get(region) ?? null,
        circuitBreakerState: breaker?.getState() ?? CircuitState.CLOSED,
        lastError: breaker?.getLastError() ?? null,
      });
    }

    return snapshots;
  }
}
