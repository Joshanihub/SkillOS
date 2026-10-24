export const MCP_ENDPOINT_PATH = "/api/mcp";
export const MCP_DEFAULT_APPLICATION_URL = "https://founderskillos.xyz";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface McpEndpointResolutionInput {
  configuredUrl?: string;
  publicBaseUrl?: string;
  /** Production always uses the app's own MCP route, never a legacy runtime URL. */
  useSameOriginDefault?: boolean;
}

export type McpEndpointResolution =
  | {
      ok: true;
      endpoint: URL;
      source: "configured" | "same_origin_default";
      ignoredConfiguredUrl: boolean;
    }
  | { ok: false; reason: "configuration_missing" | "invalid_configuration" };

function isLoopback(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname);
}

export function resolveMcpApplicationOrigin(publicBaseUrl: string | undefined = process.env.NEXT_PUBLIC_URL): URL | null {
  try {
    // Treat an unset or blank deployment variable identically. Some hosts
    // expose a configured-but-empty value, which must not turn the known
    // same-origin production default into a false MCP outage.
    const configuredBaseUrl = publicBaseUrl?.trim();
    const applicationUrl = new URL(configuredBaseUrl || MCP_DEFAULT_APPLICATION_URL);
    const localApplication = isLoopback(applicationUrl.hostname);
    if (
      applicationUrl.username || applicationUrl.password || applicationUrl.search || applicationUrl.hash ||
      (applicationUrl.protocol !== "https:" && !(applicationUrl.protocol === "http:" && localApplication))
    ) {
      return null;
    }

    return new URL(applicationUrl.origin);
  } catch {
    return null;
  }
}

function parseConfiguredEndpoint(configuredUrl: string, applicationOrigin: URL): URL | null {
  try {
    const endpoint = new URL(configuredUrl);
    const localEndpoint = isLoopback(endpoint.hostname);
    endpoint.pathname = endpoint.pathname.replace(/\/+$/, "");

    if (
      endpoint.pathname !== MCP_ENDPOINT_PATH || endpoint.search || endpoint.hash || endpoint.username || endpoint.password ||
      (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && localEndpoint)) ||
      (!localEndpoint && endpoint.origin !== applicationOrigin.origin)
    ) {
      return null;
    }

    return endpoint;
  } catch {
    return null;
  }
}

/**
 * Resolve one trusted MCP endpoint for both workflow execution and health probes.
 * Production ignores legacy MCP_SERVER_URL values and derives the endpoint from
 * the application origin; development still requires an explicit local URL.
 */
export function resolveMcpEndpoint(input: McpEndpointResolutionInput): McpEndpointResolution {
  const applicationOrigin = resolveMcpApplicationOrigin(input.publicBaseUrl);
  if (!applicationOrigin) return { ok: false, reason: "invalid_configuration" };

  if (input.useSameOriginDefault) {
    const endpoint = new URL(MCP_ENDPOINT_PATH, applicationOrigin);
    const configuredEndpoint = input.configuredUrl
      ? parseConfiguredEndpoint(input.configuredUrl, applicationOrigin)
      : null;
    return {
      ok: true,
      endpoint,
      source: "same_origin_default",
      ignoredConfiguredUrl: Boolean(input.configuredUrl && configuredEndpoint?.href !== endpoint.href),
    };
  }

  if (!input.configuredUrl) return { ok: false, reason: "configuration_missing" };

  const endpoint = parseConfiguredEndpoint(input.configuredUrl, applicationOrigin);
  if (!endpoint) return { ok: false, reason: "invalid_configuration" };

  return {
    ok: true,
    endpoint,
    source: "configured",
    ignoredConfiguredUrl: false,
  };
}
