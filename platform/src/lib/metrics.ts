// SkillOS Labs Inc — Performance Metrics Collection
// In-memory metrics aggregation with periodic flush to logs

interface MetricEntry {
  name: string;
  value: number;
  timestamp: number;
  tags?: Record<string, string>;
}

interface AggregatedMetric {
  count: number;
  sum: number;
  min: number;
  max: number;
  avg: number;
  p50: number;
  p95: number;
  p99: number;
}

class MetricsCollector {
  private metrics: Map<string, number[]> = new Map();
  private counters: Map<string, number> = new Map();
  private lastFlush: number = Date.now();
  private flushInterval: number = 60_000; // 1 minute

  /**
   * Record a timing metric (in milliseconds)
   */
  timing(name: string, value: number, tags?: Record<string, string>): void {
    const key = this.buildKey(name, tags);

    if (!this.metrics.has(key)) {
      this.metrics.set(key, []);
    }

    this.metrics.get(key)!.push(value);

    // Auto-flush if interval elapsed
    if (Date.now() - this.lastFlush > this.flushInterval) {
      this.flush();
    }
  }

  /**
   * Increment a counter
   */
  increment(name: string, value: number = 1, tags?: Record<string, string>): void {
    const key = this.buildKey(name, tags);
    this.counters.set(key, (this.counters.get(key) || 0) + value);
  }

  /**
   * Decrement a counter
   */
  decrement(name: string, value: number = 1, tags?: Record<string, string>): void {
    this.increment(name, -value, tags);
  }

  /**
   * Set a gauge value
   */
  gauge(name: string, value: number, tags?: Record<string, string>): void {
    const key = this.buildKey(name, tags);
    this.counters.set(key, value);
  }

  /**
   * Get aggregated statistics for a metric
   */
  private aggregate(values: number[]): AggregatedMetric {
    if (values.length === 0) {
      return {
        count: 0,
        sum: 0,
        min: 0,
        max: 0,
        avg: 0,
        p50: 0,
        p95: 0,
        p99: 0,
      };
    }

    const sorted = [...values].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, val) => acc + val, 0);

    return {
      count: sorted.length,
      sum,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      avg: sum / sorted.length,
      p50: this.percentile(sorted, 0.5),
      p95: this.percentile(sorted, 0.95),
      p99: this.percentile(sorted, 0.99),
    };
  }

  private percentile(sorted: number[], p: number): number {
    const index = Math.ceil(sorted.length * p) - 1;
    return sorted[Math.max(0, index)];
  }

  private buildKey(name: string, tags?: Record<string, string>): string {
    if (!tags || Object.keys(tags).length === 0) {
      return name;
    }

    const tagStr = Object.entries(tags)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v}`)
      .join(",");

    return `${name}{${tagStr}}`;
  }

  /**
   * Flush metrics to logs and reset
   */
  flush(): void {
    const now = Date.now();
    const elapsed = now - this.lastFlush;

    // Aggregate timing metrics
    const timingMetrics: Record<string, AggregatedMetric> = {};
    this.metrics.forEach((values, key) => {
      timingMetrics[key] = this.aggregate(values);
    });

    // Snapshot counters
    const counterSnapshot: Record<string, number> = {};
    this.counters.forEach((value, key) => {
      counterSnapshot[key] = value;
    });

    // Log metrics summary
    if (Object.keys(timingMetrics).length > 0 || Object.keys(counterSnapshot).length > 0) {
      console.log(
        JSON.stringify({
          type: "metrics_flush",
          timestamp: new Date().toISOString(),
          interval_ms: elapsed,
          timings: timingMetrics,
          counters: counterSnapshot,
        })
      );
    }

    // Reset
    this.metrics.clear();
    this.counters.clear();
    this.lastFlush = now;
  }

  /**
   * Get current metrics without flushing (for debugging)
   */
  snapshot(): {
    timings: Record<string, AggregatedMetric>;
    counters: Record<string, number>;
  } {
    const timingMetrics: Record<string, AggregatedMetric> = {};
    this.metrics.forEach((values, key) => {
      timingMetrics[key] = this.aggregate(values);
    });

    const counterSnapshot: Record<string, number> = {};
    this.counters.forEach((value, key) => {
      counterSnapshot[key] = value;
    });

    return {
      timings: timingMetrics,
      counters: counterSnapshot,
    };
  }
}

// Singleton metrics collector
export const metrics = new MetricsCollector();

// Flush metrics on process exit
if (typeof process !== "undefined") {
  process.on("beforeExit", () => {
    metrics.flush();
  });
}

/**
 * Decorator for automatic timing of async functions
 */
export function timed(metricName: string, tags?: Record<string, string>) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const start = Date.now();
      try {
        const result = await originalMethod.apply(this, args);
        metrics.timing(metricName, Date.now() - start, tags);
        return result;
      } catch (error) {
        metrics.timing(metricName, Date.now() - start, {
          ...tags,
          error: "true",
        });
        throw error;
      }
    };

    return descriptor;
  };
}

/**
 * Middleware-friendly timing wrapper
 */
export function measureAsync<T>(
  name: string,
  fn: () => Promise<T>,
  tags?: Record<string, string>
): Promise<T> {
  const start = Date.now();

  return fn()
    .then((result) => {
      metrics.timing(name, Date.now() - start, tags);
      return result;
    })
    .catch((error) => {
      metrics.timing(name, Date.now() - start, {
        ...tags,
        error: "true",
      });
      throw error;
    });
}

// Common metric names
export const METRICS = {
  DB_QUERY: "db.query",
  API_REQUEST: "api.request",
  API_RESPONSE_TIME: "api.response_time",
  CACHE_HIT: "cache.hit",
  CACHE_MISS: "cache.miss",
  SKILL_ACTIVATION: "skill.activation",
  WORKFLOW_EXECUTION: "workflow.execution",
  MCP_TOOL_CALL: "mcp.tool_call",
  AUTH_CHECK: "auth.check",
  KNOWLEDGE_RETRIEVAL: "knowledge.retrieval",
  LLM_CALL: "llm.call",
  ERROR_RATE: "error.rate",
} as const;
