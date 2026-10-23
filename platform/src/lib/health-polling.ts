/**
 * Keep health polling bounded and out of hidden tabs. A healthy service needs
 * bounded checks; degraded states rely on the manual retry for faster recovery.
 */
export const HEALTHY_POLL_INTERVAL_MS = 5 * 60 * 1000;
export const DEGRADED_POLL_INTERVAL_MS = 60 * 1000;
export const HEALTH_RETRY_COOLDOWN_MS = 60 * 1000;

export interface HealthSnapshot {
  status: string;
  database?: string;
  timestamp?: string;
  degradedServices?: string[];
  skillCatalog?: "available" | "empty" | "unavailable";
  services?: {
    database?: string;
    circuitBreaker?: string;
  };
}

const HEALTH_SERVICE_LABELS: Record<string, string> = {
  database: "Database",
  registry: "Skill registry",
  "skill-catalog": "Public skill catalog",
  redis: "Redis cache",
  "mcp-runtime": "MCP runtime (unavailable or unconfigured)",
  "mcp-runtime-auth-unverified": "MCP authenticated tool execution (unverified)",
  "mcp-runtime-auth-failed": "MCP authentication (failed)",
  "mcp-runtime-tool-failed": "MCP tool execution (failed)",
  "database-counts": "Database health metrics",
  "connector-fleet": "Connector fleet metrics",
};

/** Turns safe service identifiers from /api/health into actionable UI copy. */
export function getHealthDegradationMessage(health: HealthSnapshot): string | null {
  const affectedServices = (health.degradedServices ?? [])
    .map((service) => HEALTH_SERVICE_LABELS[service])
    .filter((label): label is string => Boolean(label));

  if (affectedServices.length === 0) return null;
  return `Affected services: ${affectedServices.join(", ")}.`;
}

export function getHealthPollInterval(healthStatus: string | undefined): number {
  return healthStatus === "healthy"
    ? HEALTHY_POLL_INTERVAL_MS
    : DEGRADED_POLL_INTERVAL_MS;
}

/** Performs exactly one health request and degrades safely on network or JSON failure. */
export async function fetchHealthSnapshot(
  fetcher: typeof fetch = fetch,
): Promise<HealthSnapshot> {
  try {
    const response = await fetcher("/api/health", { cache: "no-store" });
    if (!response.ok) return { status: "down", timestamp: new Date().toISOString() };

    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null || !("status" in data) || typeof data.status !== "string") {
      return { status: "down", timestamp: new Date().toISOString() };
    }
    return data as HealthSnapshot;
  } catch {
    return { status: "down", timestamp: new Date().toISOString() };
  }
}
