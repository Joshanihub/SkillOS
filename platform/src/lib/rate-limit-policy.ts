export interface RateLimitDecision {
  success: boolean;
}

export const DEFAULT_MCP_RATE_LIMIT_PER_MINUTE = 60;
const MAX_CONFORMANCE_MCP_RATE_LIMIT = 500;

/** Return true only when the caller has exhausted the request budget. */
export function shouldRejectRateLimitedRequest(result: RateLimitDecision): boolean {
  return !result.success;
}

export interface McpRateLimitContext {
  clientIp: string;
  hostname: string;
  env?: Record<string, string | undefined>;
}

/**
 * Resolve the per-minute /api/mcp rate limit.
 * Public callers always receive the 60/min default. A higher override is
 * permitted ONLY for local loopback conformance sweeps outside Vercel.
 */
export function resolveMcpRateLimitPerMinute(ctx: McpRateLimitContext): number {
  const env = ctx.env ?? process.env;
  if (env.VERCEL === "1" || env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview") {
    return DEFAULT_MCP_RATE_LIMIT_PER_MINUTE;
  }

  const isLoopbackIp =
    ctx.clientIp === "127.0.0.1" ||
    ctx.clientIp === "::1" ||
    ctx.clientIp === "::ffff:127.0.0.1";
  const isLoopbackHost = ctx.hostname === "127.0.0.1" || ctx.hostname === "localhost";
  if (!isLoopbackIp || !isLoopbackHost) {
    return DEFAULT_MCP_RATE_LIMIT_PER_MINUTE;
  }

  const rawOverride = env.SKILLOS_CONFORMANCE_MCP_RATE_LIMIT;
  if (!rawOverride) return DEFAULT_MCP_RATE_LIMIT_PER_MINUTE;

  const parsed = Number.parseInt(rawOverride, 10);
  if (!Number.isFinite(parsed) || parsed < DEFAULT_MCP_RATE_LIMIT_PER_MINUTE || parsed > MAX_CONFORMANCE_MCP_RATE_LIMIT) {
    return DEFAULT_MCP_RATE_LIMIT_PER_MINUTE;
  }
  return parsed;
}
