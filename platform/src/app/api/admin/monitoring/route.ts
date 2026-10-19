/**
 * GET /api/admin/monitoring
 * 
 * Admin-only monitoring dashboard endpoint
 * Returns real-time metrics, error statistics, and system health
 */
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { metrics } from "@/lib/metrics";
import { errorTracker } from "@/lib/error-tracker";
import { checkDatabaseHealth } from "@/lib/db-optimizer";
import { skillCache, connectorCache, routingCache, healthCache } from "@/lib/cache";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await auth();
    
    // Require admin role
    if (!session?.user || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
      return NextResponse.json(
        { error: "Admin access required", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    // Gather monitoring data
    const [dbHealth, metricsSnapshot, errorStats] = await Promise.all([
      checkDatabaseHealth(5000),
      Promise.resolve(metrics.snapshot()),
      Promise.resolve(errorTracker.getStats()),
    ]);

    const cacheStats = {
      skills: skillCache.stats(),
      connectors: connectorCache.stats(),
      routing: routingCache.stats(),
      health: healthCache.stats(),
    };

    const recentErrors = errorTracker.getRecentErrors(10);

    return NextResponse.json({
      timestamp: new Date().toISOString(),
      database: {
        healthy: dbHealth.healthy,
        latencyMs: dbHealth.latencyMs,
        error: dbHealth.error,
      },
      metrics: {
        timings: metricsSnapshot.timings,
        counters: metricsSnapshot.counters,
      },
      errors: {
        total: errorStats.totalErrors,
        byCategory: errorStats.byCategory,
        bySeverity: errorStats.bySeverity,
        topFingerprints: errorStats.topFingerprints,
        recent: recentErrors.map((err) => ({
          id: err.id,
          timestamp: err.timestamp,
          category: err.category,
          severity: err.severity,
          message: err.message,
          endpoint: err.context.endpoint,
        })),
      },
      cache: cacheStats,
      system: {
        nodeVersion: process.version,
        platform: process.platform,
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
      },
    });
  } catch (error) {
    console.error("[Monitoring API Error]", error);
    return NextResponse.json(
      { error: "Failed to fetch monitoring data", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
