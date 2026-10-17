"use client";

/**
 * ServiceStatusBanner.tsx — Global Service Status Alert
 *
 * Polls /api/health every 30 seconds and displays a dismissible banner when
 * the database is degraded or unavailable. Uses sessionStorage for dismissal
 * state (reappears on page reload if still degraded).
 *
 * Design:
 * - Hidden when status is 'ok'
 * - Warning banner when 'degraded'
 * - Error banner when 'down'
 * - ARIA role="alert" for screen readers
 * - Errors not conveyed by color alone (includes icon + text)
 * - No automatic retry loops — just status display
 */

import { useEffect, useState, useRef } from "react";
import { Warning, XCircle, X } from "@phosphor-icons/react";
import styles from "./ServiceStatusBanner.module.css";

type HealthStatus = "ok" | "degraded" | "down" | "checking";

interface HealthResponse {
  status: string;
  database?: string;
  timestamp?: string;
  services?: {
    database?: string;
    circuitBreaker?: string;
  };
}

const POLL_INTERVAL_MS = 30_000; // 30 seconds
const DISMISS_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const STORAGE_KEY = "skillos-banner-dismissed";

export function ServiceStatusBanner() {
  const [status, setStatus] = useState<HealthStatus>("checking");
  const [dismissed, setDismissed] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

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
   * Fetch health status from API
   */
  const fetchHealthStatus = async () => {
    // Cancel any in-flight request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    abortControllerRef.current = new AbortController();

    try {
      const response = await fetch("/api/health", {
        signal: abortControllerRef.current.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        // API returned error — service is down
        setStatus("down");
        setLastChecked(new Date().toISOString());
        return;
      }

      const data: HealthResponse = await response.json();
      const newStatus: HealthStatus =
        data.status === "healthy"
          ? "ok"
          : data.status === "degraded" || data.database === "circuit_open" || data.services?.database === "unavailable"
            ? "degraded"
            : "down";

      setStatus(newStatus);
      setLastChecked(data.timestamp || new Date().toISOString());

      // Clear dismissal if status improved to 'ok'
      if (newStatus === "ok" && dismissed) {
        setDismissed(false);
        if (typeof window !== "undefined") {
          sessionStorage.removeItem(STORAGE_KEY);
        }
      }
    } catch (error: unknown) {
      // Fetch failed (network error, abort, etc.)
      // Only set to 'down' if it wasn't an abort
      if (error instanceof Error && error.name !== "AbortError") {
        setStatus("down");
        setLastChecked(new Date().toISOString());
      }
    }
  };

  /**
   * Start polling health endpoint with tab visibility awareness
   */
  useEffect(() => {
    // Check dismissal state on mount
    const wasDismissed = checkDismissalState();
    setDismissed(wasDismissed);

    // Initial fetch
    fetchHealthStatus();

    // Set up polling interval
    pollTimerRef.current = setInterval(fetchHealthStatus, POLL_INTERVAL_MS);

    // Pause polling when tab is hidden
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Tab hidden, clear polling
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      } else {
        // Tab visible, resume polling
        fetchHealthStatus();
        if (!pollTimerRef.current) {
          pollTimerRef.current = setInterval(fetchHealthStatus, POLL_INTERVAL_MS);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    // Cleanup on unmount
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
              <strong>Service Degraded:</strong> Some features may be temporarily
              unavailable.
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
