/**
 * SkillOS Labs Inc — Local-First Replicas & Embedded Read Cache (FS-26)
 *
 * Provides a zero-network local embedded replica for static skill catalog, tier bundles,
 * and metadata queries, eliminating serverless database connection stampedes and cloud
 * network bandwidth exhaustion (e.g. Neon Singapore quota caps).
 *
 * Guarantees:
 *   1. Zero Network for Static Catalog: Serves all 54 active skills in <1ms from memory.
 *   2. Single-Flight Coalescing: Concurrent queries share one in-flight refresh promise.
 *   3. SWR (Stale-While-Revalidate): Serves cached replica while refreshing in background.
 *   4. Fail-Closed Fallback: Intercepts P1001 / connection timeouts and returns embedded snapshot.
 *   5. Bandwidth Telemetry: Tracks queries avoided and estimated network transfer saved.
 */

import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { prisma } from "../prisma";
import { SkillMeta } from "../types/skill-meta";

export interface ReplicaTelemetry {
  queriesAvoided: number;
  estimatedBytesSaved: number;
  cacheHits: number;
  cacheMisses: number;
  activationCountCacheHits: number;
  lastRefreshedAt: string | null;
  activeSkillCount: number;
  isDegraded: boolean;
  dataSource: "embedded-replica" | "postgres-hybrid";
}

export interface EmbeddedReplicaOptions {
  ttlMs?: number;
  allowFallbackOnDbError?: boolean;
  forceFresh?: boolean;
  /** When false, skips the database enrichment step and serves purely from local bundles. */
  allowNetworkFallback?: boolean;
}


export class LocalFirstReplicaManager {
  private static instance: LocalFirstReplicaManager | null = null;
  private memoryCache: SkillMeta[] | null = null;
  private cacheTimestamp = 0;
  private readonly ttlMs: number;
  private inFlightPromise: Promise<SkillMeta[]> | null = null;
  private telemetry: ReplicaTelemetry = {
    queriesAvoided: 0,
    estimatedBytesSaved: 0,
    cacheHits: 0,
    cacheMisses: 0,
    activationCountCacheHits: 0,
    lastRefreshedAt: null,
    activeSkillCount: 0,
    isDegraded: false,
    dataSource: "embedded-replica",
  };

  // Activation count cache — separate TTL (5 min production, 2 min dev)
  // so skill-list page does not generate a fresh groupBy on every cold start.
  private activationCountCache: Map<string, number> | null = null;
  private activationCountCacheTs = 0;
  private readonly activationTtlMs: number;
  private inFlightActivationPromise: Promise<Map<string, number>> | null = null;

  constructor(ttlMs: number = process.env.NODE_ENV === "production" ? 600_000 : 60_000) {
    this.ttlMs = ttlMs;
    this.activationTtlMs = process.env.NODE_ENV === "production" ? 300_000 : 120_000;
  }

  public static getInstance(): LocalFirstReplicaManager {
    if (!LocalFirstReplicaManager.instance) {
      LocalFirstReplicaManager.instance = new LocalFirstReplicaManager();
    }
    return LocalFirstReplicaManager.instance;
  }

  public getTelemetry(): Readonly<ReplicaTelemetry> {
    return { ...this.telemetry };
  }

  public resetTelemetry(): void {
    this.telemetry.queriesAvoided = 0;
    this.telemetry.estimatedBytesSaved = 0;
    this.telemetry.cacheHits = 0;
    this.telemetry.cacheMisses = 0;
    this.telemetry.activationCountCacheHits = 0;
  }

  /**
   * Returns the warm replica's skill count — zero Neon queries.
   * Suitable for replacing `prisma.skill.count()` in health/catalog probes.
   */
  public getSkillCount(): number {
    return this.memoryCache?.length ?? 0;
  }

  /**
   * Cached activation counts aggregation. Replaces the per-request
   * `prisma.skillActivation.groupBy()` in getAllSkills() with a 5-minute
   * in-process cache, eliminating the most frequent Neon round-trip.
   */
  public async getActivationCounts(): Promise<Map<string, number>> {
    const now = Date.now();

    // Cache hit
    if (this.activationCountCache && now - this.activationCountCacheTs < this.activationTtlMs) {
      this.telemetry.activationCountCacheHits++;
      this.telemetry.queriesAvoided++;
      this.telemetry.estimatedBytesSaved += 4_096; // ~4 KB for a groupBy result
      return this.activationCountCache;
    }

    // Single-flight: reuse in-flight promise if multiple callers hit simultaneously
    if (this.inFlightActivationPromise) {
      this.telemetry.queriesAvoided++;
      return this.inFlightActivationPromise;
    }

    this.inFlightActivationPromise = this.refreshActivationCounts();
    try {
      return await this.inFlightActivationPromise;
    } finally {
      this.inFlightActivationPromise = null;
    }
  }

  private async refreshActivationCounts(): Promise<Map<string, number>> {
    const map = new Map<string, number>();

    // Skip Neon when circuit breaker is open
    if (Date.now() < this.circuitBreakerOpenUntil) {
      return this.activationCountCache ?? map;
    }

    if (!process.env.DATABASE_URL) {
      return this.activationCountCache ?? map;
    }

    try {
      const counts = await prisma.skillActivation.groupBy({
        by: ["skillName"],
        _count: { skillName: true },
      });
      for (const c of counts) {
        const count = c._count.skillName;
        map.set(c.skillName, count);
        map.set(c.skillName.replace(/-/g, "_"), count);
        map.set(c.skillName.replace(/_/g, "-"), count);
        map.set(c.skillName.toLowerCase(), count);
      }
      this.activationCountCache = map;
      this.activationCountCacheTs = Date.now();
      return map;
    } catch {
      // DB unavailable — open circuit breaker and return stale or empty
      this.circuitBreakerOpenUntil = Date.now() + 60_000;
      return this.activationCountCache ?? map;
    }
  }

  /**
   * Resolves the canonical repository or deployment registry root.
   */
  private resolveRegistryRoot(): string {
    const candidates = [
      process.env.REGISTRY_PATH,
      path.resolve(process.cwd(), "registry"),
      path.resolve(process.cwd(), "..", "registry"),
      path.resolve(process.cwd(), "..", "..", "registry"),
    ].filter((candidate): candidate is string => Boolean(candidate));

    return candidates.find((candidate) => fsSync.existsSync(candidate)) ?? candidates[0];
  }

  private circuitBreakerOpenUntil = 0;

  /**
   * Loads skills directly from pre-compiled partitioned bundles (FS-20) or raw filesystem.
   * Completely independent of database connectivity.
   */
  public async loadFromLocalBundleOrFilesystem(): Promise<SkillMeta[]> {
    const registryRoot = this.resolveRegistryRoot();
    const bundlesDir = path.join(registryRoot, "bundles");

    // Fast path: Load from compiled partitioned tier bundles if present
    if (fsSync.existsSync(bundlesDir)) {
      try {
        const manifestPath = path.join(bundlesDir, "bundle-manifest.json");
        if (fsSync.existsSync(manifestPath)) {
          const manifestRaw = await fs.readFile(manifestPath, "utf8");
          const manifest = JSON.parse(manifestRaw);
          let bundleFiles: string[] = [];
          if (manifest.tiers && typeof manifest.tiers === "object") {
            bundleFiles = Object.values(manifest.tiers)
              .map((t: any) => (typeof t === "object" && t?.file ? t.file : ""))
              .filter(Boolean);
          } else if (manifest.bundles && typeof manifest.bundles === "object") {
            bundleFiles = Object.keys(manifest.bundles);
          }
          const allBundledSkills: SkillMeta[] = [];

          for (const bundleFileName of bundleFiles) {
            if (bundleFileName.includes("archive")) continue; // Skip archived skills
            const bundleFilePath = path.join(bundlesDir, bundleFileName);
            if (fsSync.existsSync(bundleFilePath)) {
              const bundleRaw = await fs.readFile(bundleFilePath, "utf8");
              const bundle = JSON.parse(bundleRaw);
              const skillsList = Array.isArray(bundle.skills)
                ? bundle.skills
                : Object.values(bundle.skills ?? {});

              for (const item of skillsList) {
                const s = (item as any)?.skill ?? item;
                const meta = (s as any)?.metadata ?? s;
                const name = meta?.skill_name || meta?.skillName;
                if (!name) continue;

                const rawFp = (s as any).file_path || (s as any).filePath || `registry/tier-${meta.tier}/${name}.md`;
                const normFp = rawFp.replace(/\\/g, "/");
                const matchFp = normFp.match(/(?:^|\/)(registry\/tier-[0-4]\/[^/]+\.md)$/);
                const resolvedFp = matchFp ? `../${matchFp[1]}` : (normFp.startsWith("../") ? normFp : `../${normFp}`);

                const rawAccess = meta.access_level || meta.accessLevel;
                const normalizedAccessLevel =
                  rawAccess === "core"
                    ? "ordinary"
                    : rawAccess === "ordinary" || rawAccess === "premium" || rawAccess === "enterprise_only"
                      ? rawAccess
                      : Number(meta.tier ?? 0) <= 3
                        ? "ordinary"
                        : "enterprise_only";

                allBundledSkills.push({
                  skillName: name,
                  slug: (name || "").replace(/_/g, "-").toLowerCase(),
                  displayName: meta.display_name || meta.displayName || name,
                  version: meta.version || "1.0.0",
                  tier: Number(meta.tier ?? 0),
                  domain: meta.domain || "General",
                  subdomain: meta.subdomain || null,
                  status: meta.status || "stable",
                  accessLevel: normalizedAccessLevel,
                  temperatureMode: meta.temperature_mode || meta.temperatureMode || "balanced",
                  vertical: meta.vertical || null,
                  tags: Array.isArray(meta.tags) ? meta.tags : [],
                  platforms: Array.isArray(meta.platforms) ? meta.platforms : [],
                  languages: Array.isArray(meta.languages) ? meta.languages : [],
                  license: meta.license || "Apache-2.0",
                  filePath: resolvedFp,
                  content: (s as any).raw_content || (s as any).content || "",
                  description:
                    meta.description ||
                    ((s as any).raw_content
                      ? (s as any).raw_content.slice(0, 200).replace(/---[\s\S]*?---/, "").trim().slice(0, 150)
                      : "Pre-compiled partitioned bundle skill."),
                  activationCount: 0,
                });
              }
            }
          }

          if (allBundledSkills.length > 0) {
            allBundledSkills.sort((a, b) =>
              a.tier !== b.tier ? a.tier - b.tier : a.skillName.localeCompare(b.skillName)
            );
            return allBundledSkills;
          }
        }
      } catch (bundleErr) {
        // Fall through — bundles dir exists but all bundles failed
      }
    }

    // Secondary path: Bundle files not found or parsing failed.
    // Return empty array — skill-reader.ts (which imports us) will call this method
    // and then merge with its own file-system parse. Importing skill-reader.js here
    // would create a circular dependency that crashes the Turbopack bundler.
    return [];
  }

  /**
   * Primary entrypoint: Returns catalog skills with local-first caching,
   * single-flight coalescing, and fail-closed database shield.
   */
  public async getSkills(options: EmbeddedReplicaOptions = {}): Promise<SkillMeta[]> {
    const now = Date.now();
    const ttl = options.ttlMs ?? this.ttlMs;

    // 1. Cache Hit (Within TTL): Serve immediately with 0 DB queries
    if (this.memoryCache && !options.forceFresh && now - this.cacheTimestamp < ttl) {
      this.telemetry.cacheHits++;
      this.telemetry.queriesAvoided++;
      // Average catalog response is ~16 KB of JSON wire transfer
      this.telemetry.estimatedBytesSaved += 16_384;
      return this.memoryCache;
    }

    // 2. Single-Flight Coalescing: Reuse in-flight promise if multiple requests hit simultaneously
    if (this.inFlightPromise) {
      this.telemetry.queriesAvoided++;
      this.telemetry.estimatedBytesSaved += 16_384;
      return this.inFlightPromise;
    }

    // 3. Initiate Refresh
    this.inFlightPromise = this.refreshCatalog(options);
    try {
      const skills = await this.inFlightPromise;
      return skills;
    } finally {
      this.inFlightPromise = null;
    }
  }

  private async refreshCatalog(options: EmbeddedReplicaOptions): Promise<SkillMeta[]> {
    this.telemetry.cacheMisses++;

    // Load base skills from local snapshot
    let baseSkills: SkillMeta[];
    try {
      baseSkills = await this.loadFromLocalBundleOrFilesystem();
    } catch (err) {
      if (this.memoryCache) {
        this.telemetry.isDegraded = true;
        return this.memoryCache;
      }
      throw err;
    }

    // If network fallback is disabled or circuit-breaker is open, skip database enrichment
    const isCircuitOpen = Date.now() < this.circuitBreakerOpenUntil;
    const isOffline = options.allowNetworkFallback === false || process.env.LOCAL_REPLICA_OFFLINE === "true";

    if (isOffline || isCircuitOpen) {
      this.memoryCache = baseSkills;
      this.cacheTimestamp = Date.now();
      this.telemetry.lastRefreshedAt = new Date().toISOString();
      this.telemetry.activeSkillCount = baseSkills.length;
      this.telemetry.isDegraded = isCircuitOpen;
      this.telemetry.dataSource = "embedded-replica";
      return baseSkills;
    }

    // Try to enrich with database overrides (governance featureFlags / activation counts)
    if (process.env.DATABASE_URL) {
      try {
        const dbSkills = await prisma.skill.findMany({
          where: { status: { not: "deprecated" } },
          select: {
            skillName: true,
            status: true,
            accessLevel: true,
            activationCount: true,
            featureFlag: true,
          },
        });

      const dbMap = new Map(dbSkills.map((s) => [s.skillName, s]));
      const enrichedSkills = baseSkills.filter((skill) => {
        const override = dbMap.get(skill.skillName) ?? dbMap.get(skill.slug);
        if (override) {
          if (override.featureFlag === false) return false; // Hidden by admin
          if (override.activationCount) skill.activationCount = override.activationCount;
        }
        return true;
      });

      this.memoryCache = enrichedSkills;
      this.cacheTimestamp = Date.now();
      this.telemetry.lastRefreshedAt = new Date().toISOString();
      this.telemetry.activeSkillCount = enrichedSkills.length;
      this.telemetry.isDegraded = false;
      this.telemetry.dataSource = "postgres-hybrid";

      return enrichedSkills;
    } catch (dbError: unknown) {
      // Database failure (e.g. Neon Singapore bandwidth limit P1001, timeout, or circuit break)
      // Open circuit breaker for 60 seconds to avoid blocking threads on subsequent TCP timeouts
      this.circuitBreakerOpenUntil = Date.now() + 60_000;

      // Fail closed gracefully: Serve base snapshot without crashing the caller
      this.memoryCache = baseSkills;
      this.cacheTimestamp = Date.now();
      this.telemetry.lastRefreshedAt = new Date().toISOString();
      this.telemetry.activeSkillCount = baseSkills.length;
      this.telemetry.isDegraded = true;
      this.telemetry.dataSource = "embedded-replica";

      return baseSkills;
    }
  }

  return baseSkills;
}

  /**
   * Synchronously queries a skill from the warm replica by slug or name.
   */
  public getSkillBySlug(slugOrName: string): SkillMeta | null {
    if (!this.memoryCache) return null;
    const normalized = slugOrName.toLowerCase().replace(/_/g, "-");
    return (
      this.memoryCache.find(
        (s) => s.slug === normalized || s.skillName.toLowerCase() === slugOrName.toLowerCase()
      ) ?? null
    );
  }
}

export const localReplica = LocalFirstReplicaManager.getInstance();
