"use client";

/**
 * ServiceStatusBanner.tsx — Global Service Status Alert
 *
 * Polls /api/health every 60 seconds (increased from 30s) using TanStack Query
 * and displays a dismissible banner when the database is degraded or unavailable.
 * Uses sessionStorage for dismissal state (reappears on page reload if still degraded).
 *
 * Polls at a bounded five-minute interval and pauses while the document is in
 * the background. Failed health checks are not retried automatically.
 *
 * Design:
 * - Hidden when status is 'ok'
 * - Warning banner when 'degraded'
 * - Error banner when 'down'
 * - ARIA role="alert" for screen readers
 * - Errors not conveyed by color alone (includes icon + text)
 * - No automatic retry loops — just status display
 */

import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { Warning, XCircle, X, ArrowClockwise } from "@phosphor-icons/react";
import {
  fetchHealthSnapshot,
  getHealthDegradationMessage,
  getHealthPollInterval,
  isUniversalPlatformOutage,
  HEALTH_RETRY_COOLDOWN_MS,
  type HealthSnapshot,
} from "@/lib/health-polling";
import styles from "./ServiceStatusBanner.module.css";

type HealthStatus = "ok" | "degraded" | "down" | "checking";

const DISMISS_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const STORAGE_KEY = "skillos-banner-dismissed";

export function ServiceStatusBanner() {
  const { data: session, status: sessionStatus } = useSession();
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);
  const [retryCooling, setRetryCooling] = useState(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: healthData, refetch, isFetching } = useQuery<HealthSnapshot>({
    // The health endpoint returns different detail to admins. Scope cache per
    // identity/role so an account switch cannot reuse another session's result.
    queryKey: ['health', session?.user?.id ?? "anonymous", session?.user?.role ?? "user"],
    queryFn: () => fetchHealthSnapshot(),
    staleTime: 60_000,
    enabled: sessionStatus !== "loading",
    refetchInterval: (query) => getHealthPollInterval(query.state.data?.status),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: false, // An unavailable health check must not multiply requests.
  });

  const universalOutage = healthData ? isUniversalPlatformOutage(healthData) : false;
  const degradationMessage = healthData
    ? getHealthDegradationMessage(healthData, {
        pathname: pathname ?? undefined,
        role: session?.user?.role,
        plan: (session?.user as { plan?: string } | undefined)?.plan,
      })
    : null;

  // Derive status from query data and contextual degradation relevance
  const status: HealthStatus = !healthData
    ? "checking"
    : healthData.status === "healthy"
      ? "ok"
      : universalOutage
        ? (healthData.status === "down" ? "down" : "degraded")
        : degradationMessage !== null
          ? "degraded"
          : "ok";

  const lastChecked = healthData?.timestamp || null;

  /**
   * Check if banner was recently dismissed
   */
  const checkDismissalState = (): boolean => {
    if (typeof window === "undefined") return false;

    try {
      const dismissedAt = sessionStorage.getItem(STORAGE_KEY);
      if (!dismissedAt) return false;

      const dismissedTime = parseInt(dismissedAt, 10);
      if (isNaN(dismissedTime)) return false;

      // Check if dismissal is still valid (within 5 minutes)
      const now = Date.now();
      if (now - dismissedTime > DISMISS_DURATION_MS) {
        sessionStorage.removeItem(STORAGE_KEY);
        return false;
      }

      return true;
    } catch {
      return false;
    }
  };

  /**
   * Check dismissal state on mount and clear if status improves
   */
  useEffect(() => {
    const wasDismissed = checkDismissalState();
    setDismissed(wasDismissed);
  }, []);

  useEffect(() => () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
  }, []);

  // Clear dismissal if status improved to 'ok'
  useEffect(() => {
    if (status === "ok" && dismissed) {
      setDismissed(false);
      if (typeof window !== "undefined") {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    }
  }, [status, dismissed]);

  /**
   * Handle banner dismissal
   */
  const handleDismiss = () => {
    setDismissed(true);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
      } catch {
        // sessionStorage not available — just hide visually
      }
    }
  };

  const handleRetry = () => {
    if (isFetching || retryCooling) return;
    setRetryCooling(true);
    retryTimer.current = setTimeout(() => {
      setRetryCooling(false);
      retryTimer.current = null;
    }, HEALTH_RETRY_COOLDOWN_MS);
    void refetch();
  };

  // Don't render if status is ok or still checking
  if (status === "ok" || status === "checking") {
    return null;
  }

  // Don't render if dismissed
  if (dismissed) {
    return null;
  }

  const isDegraded = status === "degraded";
  const isDown = status === "down";

  return (
    <div
      className={`${styles.banner} ${isDegraded ? styles.warning : styles.error}`}
      role="alert"
      aria-live="polite"
    >
      <div className={styles.content}>
        <div className={styles.icon} aria-hidden="true">
          {isDegraded ? <Warning size={20} weight="fill" /> : <XCircle size={20} weight="fill" />}
        </div>

        <div className={styles.message}>
          {isDegraded && (
            <>
              <strong>Service Degraded:</strong> {degradationMessage ?? "Some features may be temporarily unavailable."}
            </>
          )}
          {isDown && (
            <>
              <strong>Service Unavailable:</strong> SkillOS is experiencing
              connectivity issues. Please try again shortly.
            </>
          )}
        </div>

        <button
          type="button"
          onClick={handleRetry}
          disabled={isFetching || retryCooling}
          className={styles.retryBtn}
          aria-label={isFetching ? "Checking service status" : "Check service status again"}
        >
          <ArrowClockwise size={16} aria-hidden="true" />
          {isFetching ? "Checking…" : retryCooling ? "Wait before checking again" : "Check again"}
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          className={styles.dismissBtn}
          aria-label="Dismiss status banner"
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
}
