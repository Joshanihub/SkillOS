export type HealthScanCheckStatus = "ok" | "warn" | "error";
export type HealthScanEvidence = "live" | "configuration" | "static" | "stored_data";
export type HealthScanStatus = "healthy" | "degraded" | "critical" | "inconclusive";

export interface HealthScanSignal {
  status: HealthScanCheckStatus;
  evidence?: HealthScanEvidence;
}

export const HEALTH_SCAN_SCOPE =
  "Selected dependency, configuration, registry-shape, and stored-data checks only. It does not certify end-to-end workflows, tenant isolation, billing settlement, legal compliance, or security controls.";

/** A green overall state is reserved for live checks; partial evidence stays inconclusive. */
export function summarizeHealthScan(signals: readonly HealthScanSignal[]): HealthScanStatus {
  if (signals.length === 0) return "inconclusive";
  if (signals.some((signal) => signal.status === "error")) return "critical";
  if (signals.some((signal) => signal.status === "warn")) return "degraded";
  if (signals.some((signal) => signal.evidence !== "live")) return "inconclusive";
  return "healthy";
}
