// SkillOS Labs Inc — Structured Logging System
// Production-ready logging with contextual information and performance tracking

export type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";
export type LogContext = Record<string, unknown>;

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  context?: LogContext;
  duration?: number;
  error?: {
    name: string;
    message: string;
    stack?: string;
    code?: string;
  };
  requestId?: string;
  userId?: string;
  endpoint?: string;
}

class Logger {
  private minLevel: LogLevel;
  private isProd: boolean;

  constructor() {
    this.isProd = process.env.NODE_ENV === "production";
    this.minLevel = this.isProd ? "info" : "debug";
  }

  private shouldLog(level: LogLevel): boolean {
    const levels: LogLevel[] = ["debug", "info", "warn", "error", "fatal"];
    return levels.indexOf(level) >= levels.indexOf(this.minLevel);
  }

  private formatEntry(entry: LogEntry): string {
    if (this.isProd) {
      // Structured JSON for production log aggregation
      return JSON.stringify(entry);
    } else {
      // Human-readable for development
      const emoji = {
        debug: "🔍",
        info: "ℹ️",
        warn: "⚠️",
        error: "❌",
        fatal: "💀",
      }[entry.level];

      let output = `${emoji} [${entry.level.toUpperCase()}] ${entry.message}`;

      if (entry.duration !== undefined) {
        output += ` (${entry.duration}ms)`;
      }

      if (entry.context && Object.keys(entry.context).length > 0) {
        output += `\n  Context: ${JSON.stringify(entry.context, null, 2)}`;
      }

      if (entry.error) {
        output += `\n  Error: ${entry.error.name}: ${entry.error.message}`;
        if (entry.error.stack && !this.isProd) {
          output += `\n${entry.error.stack}`;
        }
      }

      return output;
    }
  }

  private log(level: LogLevel, message: string, context?: LogContext): void {
    if (!this.shouldLog(level)) return;

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...(context && { context }),
    };

    const formatted = this.formatEntry(entry);

    switch (level) {
      case "debug":
      case "info":
        console.log(formatted);
        break;
      case "warn":
        console.warn(formatted);
        break;
      case "error":
      case "fatal":
        console.error(formatted);
        break;
    }
  }

  debug(message: string, context?: LogContext): void {
    this.log("debug", message, context);
  }

  info(message: string, context?: LogContext): void {
    this.log("info", message, context);
  }

  warn(message: string, context?: LogContext): void {
    this.log("warn", message, context);
  }

  error(message: string, error?: Error | unknown, context?: LogContext): void {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: "error",
      message,
      ...(context && { context }),
    };

    if (error instanceof Error) {
      entry.error = {
        name: error.name,
        message: error.message,
        stack: this.isProd ? undefined : error.stack,
        code: (error as any).code,
      };
    } else if (error) {
      entry.error = {
        name: "Unknown",
        message: String(error),
      };
    }

    console.error(this.formatEntry(entry));
  }

  fatal(message: string, error?: Error | unknown, context?: LogContext): void {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: "fatal",
      message,
      ...(context && { context }),
    };

    if (error instanceof Error) {
      entry.error = {
        name: error.name,
        message: error.message,
        stack: error.stack,
        code: (error as any).code,
      };
    }

    console.error(this.formatEntry(entry));
  }

  /**
   * Create a performance timer
   */
  startTimer(): () => number {
    const start = Date.now();
    return () => Date.now() - start;
  }

  /**
   * Log with timing information
   */
  timed(level: LogLevel, message: string, duration: number, context?: LogContext): void {
    if (!this.shouldLog(level)) return;

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      duration,
      ...(context && { context }),
    };

    const formatted = this.formatEntry(entry);

    switch (level) {
      case "debug":
      case "info":
        console.log(formatted);
        break;
      case "warn":
        console.warn(formatted);
        break;
      case "error":
      case "fatal":
        console.error(formatted);
        break;
    }
  }

  /**
   * Create a child logger with persistent context
   */
  child(childContext: LogContext): ChildLogger {
    return new ChildLogger(this, childContext);
  }
}

class ChildLogger {
  constructor(
    private parent: Logger,
    private persistentContext: LogContext
  ) { }

  private mergeContext(context?: LogContext): LogContext {
    return { ...this.persistentContext, ...context };
  }

  debug(message: string, context?: LogContext): void {
    this.parent.debug(message, this.mergeContext(context));
  }

  info(message: string, context?: LogContext): void {
    this.parent.info(message, this.mergeContext(context));
  }

  warn(message: string, context?: LogContext): void {
    this.parent.warn(message, this.mergeContext(context));
  }

  error(message: string, error?: Error | unknown, context?: LogContext): void {
    this.parent.error(message, error, this.mergeContext(context));
  }

  fatal(message: string, error?: Error | unknown, context?: LogContext): void {
    this.parent.fatal(message, error, this.mergeContext(context));
  }

  startTimer(): () => number {
    return this.parent.startTimer();
  }

  timed(level: LogLevel, message: string, duration: number, context?: LogContext): void {
    this.parent.timed(level, message, duration, this.mergeContext(context));
  }

  child(childContext: LogContext): ChildLogger {
    return new ChildLogger(this.parent, this.mergeContext(childContext));
  }
}

// Singleton logger instance
export const logger = new Logger();

/**
 * Wrapper for async operations with automatic logging and timing
 */
export async function withLogging<T>(
  operation: string,
  fn: () => Promise<T>,
  context?: LogContext
): Promise<T> {
  const timer = logger.startTimer();
  const log = context ? logger.child(context) : logger;

  log.debug(`Starting: ${operation}`);

  try {
    const result = await fn();
    const duration = timer();
    log.timed("info", `Completed: ${operation}`, duration);
    return result;
  } catch (error) {
    const duration = timer();
    log.error(`Failed: ${operation}`, error, { duration });
    throw error;
  }
}
