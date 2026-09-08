import type { RuntimeIsolationPolicy } from "./types";

const SENSITIVE_ENV_VARS = new Set([
  "DATABASE_URL",
  "DIRECT_URL",
  "NEXTAUTH_SECRET",
  "AUTH_SECRET",
  "GITHUB_CLIENT_SECRET",
  "SLACK_SIGNING_SECRET",
  "TAVILY_API_KEY",
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "ENCRYPTION_KEY",
]);

/**
 * Constructs an enforceable runtime isolation policy based on skill tier and allowed connectors.
 */
export function createIsolationPolicy(
  tier: number,
  allowedConnectors: string[] = []
): RuntimeIsolationPolicy {
  if (tier <= 1) {
    return {
      isolationLevel: "process_sandbox",
      networkEgressBlocked: true,
      filesystemAccessRestricted: true,
      environmentAccessBlocked: true,
      allowedConnectors: [],
    };
  }

  return {
    isolationLevel: "capability_restricted",
    networkEgressBlocked: allowedConnectors.length === 0,
    filesystemAccessRestricted: true,
    environmentAccessBlocked: true,
    allowedConnectors,
  };
}

/**
 * Sanitizes process environment to prevent secret exfiltration during skill execution.
 */
export function sanitizeEnvironment(
  env: Record<string, string | undefined>
): Record<string, string | undefined> {
  const sanitized: Record<string, string | undefined> = {};

  for (const [key, val] of Object.entries(env)) {
    if (!SENSITIVE_ENV_VARS.has(key) && !/secret|key|token|password/i.test(key)) {
      sanitized[key] = val;
    }
  }

  return sanitized;
}

/**
 * Enforces runtime connector access control against the isolation policy.
 */
export function isConnectorPermitted(
  connectorSlug: string,
  policy: RuntimeIsolationPolicy
): boolean {
  if (policy.isolationLevel === "process_sandbox") {
    return false;
  }
  return policy.allowedConnectors.includes(connectorSlug);
}
