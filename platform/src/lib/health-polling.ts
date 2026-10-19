/**
 * Keep health polling bounded and out of hidden tabs. A healthy service needs
 * less frequent checks; degraded states remain visible with a shorter interval.
 */
export const HEALTHY_POLL_INTERVAL_MS = 5 * 60 * 1000;
export const DEGRADED_POLL_INTERVAL_MS = 60 * 1000;

export function getHealthPollInterval(healthStatus: string | undefined): number {
  return healthStatus === "healthy"
    ? HEALTHY_POLL_INTERVAL_MS
    : DEGRADED_POLL_INTERVAL_MS;
}
