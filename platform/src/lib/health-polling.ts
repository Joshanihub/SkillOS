/**
 * Keep health polling bounded and out of hidden tabs. A healthy service needs
 * bounded checks; degraded states rely on the manual retry for faster recovery.
 */
export const HEALTHY_POLL_INTERVAL_MS = 5 * 60 * 1000;
export const DEGRADED_POLL_INTERVAL_MS = 60 * 1000;
export const HEALTH_RETRY_COOLDOWN_MS = 60 * 1000;

export interface HealthSnapshot {
  status: string;
  version?: string | null;
  database?: string;
  timestamp?: string;
  degradedServices?: string[];
  casStorage?: "not_configured" | "reachable" | "unavailable" | "local_only";
  skillCatalog?: "available" | "empty" | "unavailable";
  mcpRuntimeFailureReason?:
    | "configuration_missing"
    | "invalid_configuration"
    | "endpoint_unavailable"
    | "transport_mismatch"
    | "session_unavailable"
    | "protocol_handshake_failed"
    | "authentication_failed"
    | "tool_execution_failed"
    | null;
  services?: {
    database?: string;
    circuitBreaker?: string;
  };
}

const HEALTH_SERVICE_LABELS: Record<string, string> = {
  database: "Database",
  "database-schema": "Database schema",
  "auth-persistence": "Authentication persistence",
  registry: "Skill registry",
  "skill-catalog": "Public skill catalog",
  "connector-catalog": "Connector catalog",
  "cas-storage": "CAS storage probe failed",
  redis: "Redis cache",
  "mcp-runtime": "MCP runtime (unavailable or unconfigured)",
  "mcp-runtime-auth-unverified": "MCP authenticated tool execution (unverified)",
  "mcp-runtime-auth-failed": "MCP authentication (failed)",
  "mcp-runtime-tool-failed": "MCP tool execution (failed)",
  "database-counts": "Database health metrics",
  "connector-fleet": "Connector fleet metrics",
};

const MCP_FAILURE_LABELS: Record<NonNullable<HealthSnapshot["mcpRuntimeFailureReason"]>, string> = {
  configuration_missing: "MCP_SERVER_URL is not configured",
  invalid_configuration: "MCP workflow endpoint configuration is invalid",
  endpoint_unavailable: "MCP workflow endpoint is unreachable",
  transport_mismatch: "MCP endpoint did not return the expected Streamable HTTP response",
  session_unavailable: "Authenticated MCP execution could not be verified for this request",
  protocol_handshake_failed: "MCP protocol handshake failed",
  authentication_failed: "MCP authentication failed",
  tool_execution_failed: "MCP system health tool execution failed",
};

export type HealthAlertScope = "universal" | "workflows" | "admin" | "all";

export interface HealthDegradationOptions {
  scope?: HealthAlertScope;
  pathname?: string;
  role?: string;
  plan?: string;
}

export const UNIVERSAL_HEALTH_SERVICES = new Set([
  "database",
  "database-schema",
  "auth-persistence",
  "registry",
  "skill-catalog",
]);

export const WORKFLOW_HEALTH_SERVICES = new Set([
  "mcp-runtime",
  "mcp-runtime-auth-unverified",
  "mcp-runtime-auth-failed",
  "mcp-runtime-tool-failed",
]);

export const ADMIN_TELEMETRY_SERVICES = new Set([
  "database-counts",
  "connector-fleet",
  "redis",
  "cas-storage",
]);

export function resolveHealthAlertScope(options?: HealthDegradationOptions): HealthAlertScope {
  if (options?.scope) return options.scope;
  const path = options?.pathname;
  if (!path) return "all";

  if (path.startsWith("/admin")) return "admin";
  if (path.startsWith("/workflows") || path.startsWith("/dashboard/workflows") || path.startsWith("/studio")) {
    return "workflows";
  }
  return "universal";
}

export function isUniversalPlatformOutage(health: HealthSnapshot): boolean {
  if (health.status === "down") return true;
  if (health.database === "circuit_open" || health.services?.database === "unavailable") return true;
  const degraded = health.degradedServices ?? [];
  return degraded.some((s) => UNIVERSAL_HEALTH_SERVICES.has(s));
}

/** Turns safe service identifiers from /api/health into actionable UI copy, filtered dynamically by surface scope. */
export function getHealthDegradationMessage(
  health: HealthSnapshot,
  options?: HealthDegradationOptions,
): string | null {
  const scope = resolveHealthAlertScope(options);
  const rawServices = health.degradedServices ?? [];

  const filteredServices = rawServices.filter((service) => {
    if (scope === "all") return true;
    if (UNIVERSAL_HEALTH_SERVICES.has(service)) return true;

    if (scope === "workflows") {
      return WORKFLOW_HEALTH_SERVICES.has(service);
    }
    if (scope === "admin") {
      return WORKFLOW_HEALTH_SERVICES.has(service) || ADMIN_TELEMETRY_SERVICES.has(service);
    }

    // Universal browsing surface: non-universal subsystem alerts are suppressed
    return false;
  });

  const affectedServices = filteredServices
    .map((service) => {
      if (service === "cas-storage" && health.casStorage === "not_configured") {
        return "CAS storage is not configured";
      }
      if (service.startsWith("mcp-runtime") && health.mcpRuntimeFailureReason) {
        return MCP_FAILURE_LABELS[health.mcpRuntimeFailureReason];
      }
      return HEALTH_SERVICE_LABELS[service];
    })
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
