// SkillOS Labs Inc — Error Tracking and Aggregation
// Captures, categorizes, and reports errors with context

import { logger } from "./logger";
import { metrics, METRICS } from "./metrics";

export type ErrorSeverity = "low" | "medium" | "high" | "critical";
export type ErrorCategory =
  | "authentication"
  | "authorization"
  | "validation"
  | "database"
  | "external_api"
  | "rate_limit"
  | "timeout"
  | "not_found"
  | "conflict"
  | "internal"
  | "unknown";

export interface ErrorContext {
  userId?: string;
  requestId?: string;
  endpoint?: string;
  operation?: string;
  metadata?: Record<string, unknown>;
}

export interface TrackedError {
  id: string;
  timestamp: string;
  message: string;
  category: ErrorCategory;
  severity: ErrorSeverity;
  stack?: string;
  context: ErrorContext;
  fingerprint: string;
}

class ErrorTracker {
  private errors: TrackedError[] = [];
  private errorCounts: Map<string, number> = new Map();
  private maxStoredErrors = 100;

  /**
   * Track an error with context
   */
  track(
    error: Error | unknown,
    category: ErrorCategory,
    severity: ErrorSeverity,
    context: ErrorContext = {}
  ): string {
    const errorId = this.generateId();
    const timestamp = new Date().toISOString();

    let message: string;
    let stack: string | undefined;

    if (error instanceof Error) {
      message = error.message;
      stack = error.stack;
    } else {
      message = String(error);
    }

    const fingerprint = this.generateFingerprint(message, category, context.endpoint);

    const trackedError: TrackedError = {
      id: errorId,
      timestamp,
      message,
      category,
      severity,
      stack: process.env.NODE_ENV === "production" ? undefined : stack,
      context,
      fingerprint,
    };

    // Store error (with size limit)
    this.errors.push(trackedError);
    if (this.errors.length > this.maxStoredErrors) {
      this.errors.shift();
    }

    // Increment error count by fingerprint
    this.errorCounts.set(fingerprint, (this.errorCounts.get(fingerprint) || 0) + 1);

    // Log the error
    logger.error(
      `[${category}/${severity}] ${message}`,
      error instanceof Error ? error : undefined,
      {
        errorId,
        fingerprint,
        occurrences: this.errorCounts.get(fingerprint),
        ...context,
      }
    );

    // Record metrics
    metrics.increment(METRICS.ERROR_RATE, 1, {
      category,
      severity,
    });

    // Alert on critical errors
    if (severity === "critical") {
      this.alertCriticalError(trackedError);
    }

    return errorId;
  }

  /**
   * Categorize an error automatically based on error type/message
   */
  categorize(error: Error | unknown): ErrorCategory {
    if (error instanceof Error) {
      const message = error.message.toLowerCase();
      const name = error.name.toLowerCase();

      // Authentication errors
      if (
        message.includes("unauthorized") ||
        message.includes("unauthenticated") ||
        name.includes("autherror")
      ) {
        return "authentication";
      }

      // Authorization errors
      if (
        message.includes("forbidden") ||
        message.includes("insufficient") ||
        message.includes("permission")
      ) {
        return "authorization";
      }

      // Validation errors
      if (
        message.includes("invalid") ||
        message.includes("validation") ||
        name.includes("validationerror")
      ) {
        return "validation";
      }

      // Database errors
      if (
        message.includes("database") ||
        message.includes("prisma") ||
        message.includes("sql") ||
        name.includes("dberror")
      ) {
        return "database";
      }

      // Rate limit errors
      if (message.includes("rate limit") || message.includes("too many requests")) {
        return "rate_limit";
      }

      // Timeout errors
      if (
        message.includes("timeout") ||
        message.includes("timed out") ||
        name.includes("timeouterror")
      ) {
        return "timeout";
      }

      // Not found errors
      if (message.includes("not found") || name.includes("notfounderror")) {
        return "not_found";
      }

      // Conflict errors
      if (message.includes("conflict") || message.includes("already exists")) {
        return "conflict";
      }

      // External API errors
      if (message.includes("fetch") || message.includes("network") || message.includes("api")) {
        return "external_api";
      }
    }

    return "unknown";
  }

  /**
   * Determine severity automatically
   */
  assessSeverity(category: ErrorCategory, error: Error | unknown): ErrorSeverity {
    // Critical categories
    if (category === "database" || category === "internal") {
      return "critical";
    }

    // High severity
    if (category === "authentication" || category === "external_api") {
      return "high";
    }

    // Medium severity
    if (
      category === "authorization" ||
      category === "timeout" ||
      category === "conflict"
    ) {
      return "medium";
    }

    // Low severity
    return "low";
  }

  /**
   * Quick track with auto-categorization
   */
  trackAuto(error: Error | unknown, context: ErrorContext = {}): string {
    const category = this.categorize(error);
    const severity = this.assessSeverity(category, error);
    return this.track(error, category, severity, context);
  }

  /**
   * Get recent errors
   */
  getRecentErrors(limit = 20): TrackedError[] {
    return this.errors.slice(-limit);
  }

  /**
   * Get error statistics
   */
  getStats(): {
    totalErrors: number;
    byCategory: Record<string, number>;
    bySeverity: Record<string, number>;
    topFingerprints: Array<{ fingerprint: string; count: number }>;
  } {
    const byCategory: Record<string, number> = {};
    const bySeverity: Record<string, number> = {};

    for (const error of this.errors) {
      byCategory[error.category] = (byCategory[error.category] || 0) + 1;
      bySeverity[error.severity] = (bySeverity[error.severity] || 0) + 1;
    }

    const topFingerprints = Array.from(this.errorCounts.entries())
      .map(([fingerprint, count]) => ({ fingerprint, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      totalErrors: this.errors.length,
      byCategory,
      bySeverity,
      topFingerprints,
    };
  }

  /**
   * Clear stored errors (for testing or memory management)
   */
  clear(): void {
    this.errors = [];
    this.errorCounts.clear();
  }

  private generateId(): string {
    return `err_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateFingerprint(
    message: string,
    category: ErrorCategory,
    endpoint?: string
  ): string {
    // Create a stable fingerprint for grouping similar errors
    const normalized = message
      .toLowerCase()
      .replace(/\d+/g, "N") // Replace numbers with N
      .replace(/['"]/g, "") // Remove quotes
      .slice(0, 100);

    const parts = [category, endpoint || "unknown", normalized];
    return parts.join("::");
  }

  private alertCriticalError(error: TrackedError): void {
    // In production, this would send to alerting service (PagerDuty, Slack, etc.)
    console.error(
      JSON.stringify({
        type: "CRITICAL_ERROR_ALERT",
        timestamp: error.timestamp,
        errorId: error.id,
        message: error.message,
        category: error.category,
        context: error.context,
      })
    );
  }
}

// Singleton error tracker
export const errorTracker = new ErrorTracker();

/**
 * Wrapper for API route error handling
 */
export function handleApiError(
  error: Error | unknown,
  context: ErrorContext = {}
): {
  status: number;
  body: { error: string; code: string; errorId: string };
} {
  const category = errorTracker.categorize(error);
  const severity = errorTracker.assessSeverity(category, error);
  const errorId = errorTracker.track(error, category, severity, context);

  // Map category to HTTP status
  const statusMap: Record<ErrorCategory, number> = {
    authentication: 401,
    authorization: 403,
    validation: 400,
    not_found: 404,
    conflict: 409,
    rate_limit: 429,
    timeout: 504,
    database: 503,
    external_api: 502,
    internal: 500,
    unknown: 500,
  };

  const status = statusMap[category];
  
  const codeMap: Record<ErrorCategory, string> = {
    authentication: "UNAUTHENTICATED",
    authorization: "FORBIDDEN",
    validation: "INVALID_INPUT",
    not_found: "NOT_FOUND",
    conflict: "CONFLICT",
    rate_limit: "RATE_LIMIT_EXCEEDED",
    timeout: "TIMEOUT",
    database: "DATABASE_ERROR",
    external_api: "EXTERNAL_SERVICE_ERROR",
    internal: "INTERNAL_ERROR",
    unknown: "UNKNOWN_ERROR",
  };

  return {
    status,
    body: {
      error: error instanceof Error ? error.message : String(error),
      code: codeMap[category],
      errorId,
    },
  };
}
