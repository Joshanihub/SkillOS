"use client";

/**
 * ErrorBoundaryWithRetry.tsx — React Error Boundary with Manual Retry
 *
 * Catches rendering errors in child components and shows a fallback UI with
 * a manual "Try again" button. No automatic retries.
 *
 * Features:
 * - Catches errors in component tree
 * - Shows user-friendly error message (no stack traces)
 * - Manual retry button with 3-second cooldown
 * - Optional: display last-known cached data alongside error
 * - ARIA role="alert" for accessibility
 * - Color not the only indicator (icon + text)
 */

import React, { Component, ReactNode } from "react";
import { Warning, ArrowClockwise } from "@phosphor-icons/react";
import styles from "./ErrorBoundaryWithRetry.module.css";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  lastKnownData?: ReactNode;
  onRetry?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  lastRetryTime: number;
  isInCooldown: boolean;
  cooldownSecondsLeft: number;
}

const COOLDOWN_SECONDS = 3;

export class ErrorBoundaryWithRetry extends Component<Props, State> {
  private cooldownTimer: NodeJS.Timeout | null = null;
  private cooldownTickTimer: NodeJS.Timeout | null = null;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      lastRetryTime: 0,
      isInCooldown: false,
      cooldownSecondsLeft: 0,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Log error details to console for debugging (not to user)
    console.error("[Error Boundary] Caught error:", error, errorInfo);
  }

  componentWillUnmount() {
    this.clearCooldownTimers();
  }

  clearCooldownTimers() {
    if (this.cooldownTimer) {
      clearTimeout(this.cooldownTimer);
      this.cooldownTimer = null;
    }
    if (this.cooldownTickTimer) {
      clearInterval(this.cooldownTickTimer);
      this.cooldownTickTimer = null;
    }
  }

  handleRetry = () => {
    const { onRetry } = this.props;

    // Start cooldown
    this.setState({
      isInCooldown: true,
      cooldownSecondsLeft: COOLDOWN_SECONDS,
      lastRetryTime: Date.now(),
    });

    // Countdown timer (update every second)
    this.cooldownTickTimer = setInterval(() => {
      this.setState((prevState) => {
        const newSecondsLeft = prevState.cooldownSecondsLeft - 1;
        if (newSecondsLeft <= 0) {
          this.clearCooldownTimers();
          return {
            cooldownSecondsLeft: 0,
          };
        }
        return {
          cooldownSecondsLeft: newSecondsLeft,
        };
      });
    }, 1000);

    // End cooldown after delay
    this.cooldownTimer = setTimeout(() => {
      this.clearCooldownTimers();
      this.setState({
        isInCooldown: false,
        cooldownSecondsLeft: 0,
      });
    }, COOLDOWN_SECONDS * 1000);

    // Call optional retry callback
    if (onRetry) {
      onRetry();
    }

    // Reset error state after cooldown
    setTimeout(() => {
      this.setState({
        hasError: false,
        error: null,
      });
    }, COOLDOWN_SECONDS * 1000);
  };

  render() {
    const { hasError, error, isInCooldown, cooldownSecondsLeft } = this.state;
    const { children, fallback, lastKnownData } = this.props;

    if (hasError) {
      // Use custom fallback if provided
      if (fallback) {
        return fallback;
      }

      // Default error UI
      return (
        <div className={styles.container} role="alert" aria-live="assertive">
          <div className={styles.errorCard}>
            <div className={styles.iconWrapper} aria-hidden="true">
              <Warning size={32} weight="fill" />
            </div>

            <h2 className={styles.title}>Something went wrong</h2>

            <p className={styles.message}>
              An error occurred while rendering this section. You can try again,
              or contact support if the problem persists.
            </p>

            {/* Show sanitized error name (not full stack trace) */}
            {error && (
              <p className={styles.errorType}>
                Error type: {error.name || "Unknown"}
              </p>
            )}

            <button
              type="button"
              onClick={this.handleRetry}
              disabled={isInCooldown}
              className={styles.retryBtn}
              aria-label={
                isInCooldown
                  ? `Try again (wait ${cooldownSecondsLeft} seconds)`
                  : "Try again"
              }
            >
              <ArrowClockwise size={16} />
              <span>
                {isInCooldown
                  ? `Try again (${cooldownSecondsLeft}s)`
                  : "Try again"}
              </span>
            </button>

            {/* Show last-known cached data if provided */}
            {lastKnownData && (
              <div className={styles.cachedData}>
                <div className={styles.cachedLabel}>
                  <Warning size={14} />
                  <span>Showing last-known data (may be out of date)</span>
                </div>
                <div className={styles.cachedContent}>{lastKnownData}</div>
              </div>
            )}
          </div>
        </div>
      );
    }

    return children;
  }
}
