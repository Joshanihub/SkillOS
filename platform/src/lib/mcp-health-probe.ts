import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export const MCP_HEALTH_PROBE_TIMEOUT_MS = 3_000;
export const MCP_HEALTH_MAX_COOKIE_BYTES = 8_192;
export const MCP_HEALTH_MAX_ENDPOINT_RESPONSE_BYTES = 4_096;
export const MCP_HEALTH_MAX_TOOL_RESPONSE_BYTES = 65_536;

export type McpRuntimeProbeStatus =
  | "not_configured"
  | "unavailable"
  | "authenticated_tool_execution_unverified"
  | "authentication_failed"
  | "tool_execution_failed"
  | "authenticated_tool_execution_verified";

export type McpRuntimeDegradedService =
  | "mcp-runtime"
  | "mcp-runtime-auth-unverified"
  | "mcp-runtime-auth-failed"
  | "mcp-runtime-tool-failed";

export function getMcpRuntimeDegradedService(status: McpRuntimeProbeStatus): McpRuntimeDegradedService | null {
  switch (status) {
    case "not_configured":
    case "unavailable":
      return "mcp-runtime";
    case "authenticated_tool_execution_unverified":
      return "mcp-runtime-auth-unverified";
    case "authentication_failed":
      return "mcp-runtime-auth-failed";
    case "tool_execution_failed":
      return "mcp-runtime-tool-failed";
    case "authenticated_tool_execution_verified":
      return null;
  }
}

export interface McpRuntimeProbeInput {
  mcpServerUrl?: string;
  publicBaseUrl?: string;
  requestOrigin?: string;
  cookie?: string | null;
  fetcher?: typeof fetch;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLoopback(url: URL): boolean {
  return LOOPBACK_HOSTS.has(url.hostname);
}

function resolveMcpEndpoint(mcpServerUrl: string | undefined, publicBaseUrl: string | undefined): URL | null {
  if (!mcpServerUrl) return null;

  try {
    const endpoint = new URL(mcpServerUrl);
    const isLocal = isLoopback(endpoint);
    endpoint.pathname = endpoint.pathname.replace(/\/+$/, "");
    if (
      endpoint.pathname !== "/api/mcp" || endpoint.search || endpoint.hash || endpoint.username || endpoint.password ||
      (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && isLocal))
    ) {
      return null;
    }

    if (!isLocal) {
      const canonicalOrigin = new URL(publicBaseUrl ?? "https://founderskillos.xyz").origin;
      if (endpoint.origin !== canonicalOrigin) return null;
    }

    return endpoint;
  } catch {
    return null;
  }
}

function mayForwardSessionCookie(endpoint: URL, requestOrigin: string | undefined): boolean {
  if (!requestOrigin) return false;

  try {
    const requestUrl = new URL(requestOrigin);
    if (requestUrl.origin === endpoint.origin) return true;

    // Local development commonly uses localhost in the browser and 127.0.0.1
    // in server configuration. Permit only same-scheme, same-port loopback hops.
    return isLoopback(requestUrl) && isLoopback(endpoint) &&
      requestUrl.protocol === endpoint.protocol && requestUrl.port === endpoint.port;
  } catch {
    return false;
  }
}

function getToolResultContent(result: unknown): Array<{ type: string; text?: string }> {
  if (typeof result !== "object" || result === null || !("content" in result) || !Array.isArray(result.content)) return [];
  return result.content.filter((block): block is { type: string; text?: string } =>
    typeof block === "object" && block !== null && "type" in block && typeof block.type === "string"
  );
}

function isToolResultError(result: unknown): boolean {
  return typeof result === "object" && result !== null && "isError" in result && result.isError === true;
}

function limitResponseBodyBytes(
  response: Response,
  maximumBytes: number,
  onSettled?: () => void,
): Response {
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    onSettled?.();
  };

  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (!/^\d+$/.test(declaredLength) || !Number.isSafeInteger(parsedLength) || parsedLength > maximumBytes) {
      void response.body?.cancel().catch(() => undefined);
      settle();
      throw new Error("MCP health response exceeded its configured byte limit.");
    }
  }

  if (!response.body || [204, 205, 304].includes(response.status)) {
    settle();
    return response;
  }

  const reader = response.body.getReader();
  let observedBytes = 0;
  const limitedBody = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const chunk = await reader.read();
        if (chunk.done) {
          controller.close();
          reader.releaseLock();
          settle();
          return;
        }

        observedBytes += chunk.value.byteLength;
        if (observedBytes > maximumBytes) {
          try {
            await reader.cancel("MCP health response exceeded its configured byte limit.");
          } finally {
            reader.releaseLock();
            settle();
          }
          controller.error(new Error("MCP health response exceeded its configured byte limit."));
          return;
        }

        controller.enqueue(chunk.value);
      } catch (error) {
        try {
          reader.releaseLock();
        } catch {
          // A pending read keeps the lock held until its cancellation settles.
        }
        settle();
        controller.error(error);
      }
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason);
      } finally {
        reader.releaseLock();
        settle();
      }
    },
  }, { highWaterMark: 0 });

  return new Response(limitedBody, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

function hasAuthenticatedSystemHealthResult(result: unknown): boolean {
  if (isToolResultError(result)) return false;
  return getToolResultContent(result).some((block) =>
    block.type === "text" && /- \*\*Authentication:\*\* authenticated \(role: [^,]+, plan: [^)]+\);/.test(block.text ?? "")
  );
}

/**
 * Verify the configured Streamable HTTP endpoint and, when the current admin
 * session can be forwarded safely, execute the existing read-only system_health
 * MCP tool through the official client transport.
 */
export async function probeMcpRuntime(input: McpRuntimeProbeInput): Promise<McpRuntimeProbeStatus> {
  const endpoint = resolveMcpEndpoint(input.mcpServerUrl, input.publicBaseUrl);
  if (!input.mcpServerUrl) return "not_configured";
  if (!endpoint) return "unavailable";

  const fetcher = input.fetcher ?? fetch;
  const reachabilityController = new AbortController();
  const reachabilityTimeout = setTimeout(() => reachabilityController.abort(), MCP_HEALTH_PROBE_TIMEOUT_MS);
  try {
    const response = await fetcher(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: reachabilityController.signal,
    });
    if (!response.ok) return "unavailable";

    const boundedResponse = limitResponseBodyBytes(response, MCP_HEALTH_MAX_ENDPOINT_RESPONSE_BYTES);
    const responseText = await boundedResponse.text();
    const payload = JSON.parse(responseText) as { status?: string; transport?: string };
    if (payload.status !== "ok" || payload.transport !== "stateless-streamable-http") return "unavailable";
  } catch {
    return "unavailable";
  } finally {
    clearTimeout(reachabilityTimeout);
  }

  const cookie = input.cookie?.trim() ?? "";
  if (!cookie || new TextEncoder().encode(cookie).byteLength > MCP_HEALTH_MAX_COOKIE_BYTES || !mayForwardSessionCookie(endpoint, input.requestOrigin)) {
    return "authenticated_tool_execution_unverified";
  }

  const deadline = Date.now() + MCP_HEALTH_PROBE_TIMEOUT_MS;
  const guardedFetch: typeof fetch = async (request, init) => {
    const requestUrl = new URL(request instanceof Request ? request.url : String(request));
    if (requestUrl.origin !== endpoint.origin || requestUrl.pathname !== endpoint.pathname) {
      throw new Error("MCP health probe attempted a request outside its configured endpoint.");
    }

    const headers = new Headers(request instanceof Request ? request.headers : undefined);
    new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
    headers.set("cookie", cookie);

    const requestController = new AbortController();
    const abortFromTransport = () => requestController.abort(init?.signal?.reason);
    if (init?.signal?.aborted) abortFromTransport();
    else init?.signal?.addEventListener("abort", abortFromTransport, { once: true });
    const remainingMs = Math.max(1, deadline - Date.now());
    const requestTimeout = setTimeout(() => requestController.abort(), remainingMs);

    try {
      const response = await fetcher(request, {
        ...init,
        headers,
        cache: "no-store",
        redirect: "error",
        signal: requestController.signal,
      });
      return limitResponseBodyBytes(response, MCP_HEALTH_MAX_TOOL_RESPONSE_BYTES, () => {
        clearTimeout(requestTimeout);
        init?.signal?.removeEventListener("abort", abortFromTransport);
      });
    } catch (error) {
      clearTimeout(requestTimeout);
      init?.signal?.removeEventListener("abort", abortFromTransport);
      throw error;
    }
  };

  const transport = new StreamableHTTPClientTransport(endpoint, {
    fetch: guardedFetch,
    redirectPolicy: "same-origin",
  });
  const client = new Client({ name: "skillos-health-probe", version: "1.0.0" }, { capabilities: {} });

  try {
    await client.connect(transport);
  } catch {
    await transport.close().catch(() => undefined);
    return "unavailable";
  }

  try {
    const result = await client.callTool({ name: "system_health", arguments: {} }, undefined, { timeout: MCP_HEALTH_PROBE_TIMEOUT_MS });
    return hasAuthenticatedSystemHealthResult(result)
      ? "authenticated_tool_execution_verified"
      : isToolResultError(result) ? "tool_execution_failed" : "authentication_failed";
  } catch {
    return "tool_execution_failed";
  } finally {
    await transport.close().catch(() => undefined);
  }
}
