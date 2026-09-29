/**
 * lib/logger.ts — Structured JSON Logger
 *
 * Provides a thin, zero-dependency structured logging layer that:
 *   - Emits newline-delimited JSON to stdout/stderr in production
 *   - Falls back to human-readable format in development (NODE_ENV !== "production")
 *   - Never throws — every log call is wrapped in a try/catch
 *   - Is safe for Edge Runtime (no process.env.NODE_DEBUG or fs dependencies)
 *
 * Usage:
 *   import { logger } from "@/lib/logger";
 *   logger.info("Request received", { path: req.url, userId });
 *   logger.warn("Rate limit approaching", { userId, usage: 180, quota: 200 });
 *   logger.error("Webhook handler failed", { eventId, error: err.message });
 *
 * Log levels (in order of severity):
 *   debug  - verbose diagnostics, suppressed in production unless LOG_LEVEL=debug
 *   info   - routine operational events
 *   warn   - recoverable issues or approaching limits
 *   error  - errors that require investigation
 *
 * Environment:
 *   LOG_LEVEL  - minimum log level to emit (default: "info" in prod, "debug" in dev)
 *   LOG_FORMAT - "json" | "pretty" (default: "json" in prod, "pretty" in dev)
 *
 * 3AM test: every log line is machine-parseable, includes a timestamp, level,
 * message, and caller-supplied context. Log aggregators (Datadog, Loki, CloudWatch)
 * can extract these fields without custom parsers.
 */

type LogLevel = "debug" | "info" | "warn" | "error";
type LogContext = Record<string, unknown>;

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 0,
  info:  1,
  warn:  2,
  error: 3,
};

const LEVEL_COLORS: Record<LogLevel, string> = {
  debug: "\x1b[90m", // grey
  info:  "\x1b[36m", // cyan
  warn:  "\x1b[33m", // yellow
  error: "\x1b[31m", // red
};
const RESET = "\x1b[0m";

function resolveMinLevel(): LogLevel {
  const envLevel = process.env.LOG_LEVEL?.toLowerCase() as LogLevel | undefined;
  if (envLevel && envLevel in LEVEL_ORDER) return envLevel;
  return process.env.NODE_ENV === "production" ? "info" : "debug";
}

function resolveFormat(): "json" | "pretty" {
  if (process.env.LOG_FORMAT === "json") return "json";
  if (process.env.LOG_FORMAT === "pretty") return "pretty";
  return process.env.NODE_ENV === "production" ? "json" : "pretty";
}

function emit(level: LogLevel, message: string, ctx?: LogContext): void {
  try {
    const minLevel = resolveMinLevel();
    if (LEVEL_ORDER[level] < LEVEL_ORDER[minLevel]) return;

    const format = resolveFormat();
    const ts = new Date().toISOString();
    const entry = { ts, level, msg: message, ...ctx };

    if (format === "json") {
      const line = JSON.stringify(entry);
      if (level === "error" || level === "warn") {
        process.stderr.write(line + "\n");
      } else {
        process.stdout.write(line + "\n");
      }
    } else {
      // Pretty-print for local dev
      const color = LEVEL_COLORS[level] ?? "";
      const prefix = `${color}[${level.toUpperCase()}]${RESET} ${ts}`;
      const ctxStr = ctx && Object.keys(ctx).length > 0 ? " " + JSON.stringify(ctx) : "";
      const line = `${prefix} ${message}${ctxStr}`;
      if (level === "error" || level === "warn") {
        process.stderr.write(line + "\n");
      } else {
        process.stdout.write(line + "\n");
      }
    }
  } catch {
    // Never let the logger itself crash the application
  }
}

export const logger = {
  debug: (message: string, ctx?: LogContext) => emit("debug", message, ctx),
  info:  (message: string, ctx?: LogContext) => emit("info",  message, ctx),
  warn:  (message: string, ctx?: LogContext) => emit("warn",  message, ctx),
  error: (message: string, ctx?: LogContext) => emit("error", message, ctx),

  /**
   * Log an error object with auto-extracted message and stack.
   * Avoids leaking raw stack traces to callers; only logs to server stderr.
   */
  exception: (message: string, err: unknown, ctx?: LogContext) => {
    const errorCtx: LogContext = {
      ...ctx,
      errorType: err instanceof Error ? err.name : typeof err,
      errorMsg:  err instanceof Error ? err.message : String(err),
    };
    // Stack is only included in non-production for debugging
    if (process.env.NODE_ENV !== "production" && err instanceof Error && err.stack) {
      errorCtx.stack = err.stack;
    }
    emit("error", message, errorCtx);
  },

  /**
   * Create a child logger that automatically includes shared context on every call.
   *
   * @example
   * const log = logger.child({ requestId: "abc123", userId });
   * log.info("Processing request");  // → { requestId: "abc123", userId: ..., msg: "..." }
   */
  child: (sharedCtx: LogContext) => ({
    debug: (message: string, ctx?: LogContext) => emit("debug", message, { ...sharedCtx, ...ctx }),
    info:  (message: string, ctx?: LogContext) => emit("info",  message, { ...sharedCtx, ...ctx }),
    warn:  (message: string, ctx?: LogContext) => emit("warn",  message, { ...sharedCtx, ...ctx }),
    error: (message: string, ctx?: LogContext) => emit("error", message, { ...sharedCtx, ...ctx }),
    exception: (message: string, err: unknown, ctx?: LogContext) => {
      const errorCtx: LogContext = {
        ...sharedCtx,
        ...ctx,
        errorType: err instanceof Error ? err.name : typeof err,
        errorMsg:  err instanceof Error ? err.message : String(err),
      };
      if (process.env.NODE_ENV !== "production" && err instanceof Error && err.stack) {
        errorCtx.stack = err.stack;
      }
      emit("error", message, errorCtx);
    },
  }),
} as const;

export type Logger = typeof logger;
export type ChildLogger = ReturnType<typeof logger.child>;
