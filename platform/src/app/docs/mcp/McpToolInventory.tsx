"use client";

import { useCallback, useEffect, useState } from "react";

interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export function McpToolInventory(): React.JSX.Element {
  const [tools, setTools] = useState<McpTool[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [origin, setOrigin] = useState<string | null>(null);

  const loadInventory = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    setTools(null);
    try {
      const response = await fetch("/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: "docs-inventory", method: "tools/list" }),
        cache: "no-store",
        signal,
      });
      const payload = await response.json().catch(() => null) as { error?: { message?: string }; result?: { tools?: McpTool[] } } | null;
      if (!response.ok || !payload || !Array.isArray(payload.result?.tools)) {
        throw new Error(payload?.error?.message ?? `The deployed MCP tool list could not be loaded (HTTP ${response.status}).`);
      }
      setTools(payload.result.tools);
    } catch (loadError) {
      if (signal?.aborted) return;
      setError(loadError instanceof Error ? loadError.message : "The deployed MCP tool list could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setOrigin(window.location.origin);
    void loadInventory(controller.signal);
    return () => controller.abort();
  }, [loadInventory]);

  return (
    <section aria-labelledby="mcp-live-tools-heading" style={{ border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)", padding: "var(--space-5)" }}>
      <h2 id="mcp-live-tools-heading" style={{ marginTop: 0 }}>Tool inventory from this deployment</h2>
      <p style={{ color: "var(--text-secondary)" }}>
        Endpoint: <code>{origin ? `${origin}/api/mcp` : "/api/mcp"}</code>. The list below is fetched from <code>tools/list</code>; it does not imply that every tool is configured, authorized, or operational.
      </p>
      {loading && <p role="status">Loading the current tool list…</p>}
      {error && <div role="alert"><p>{error}</p><button type="button" className="btn btn--secondary btn--sm" onClick={() => void loadInventory()}>Retry</button></div>}
      {tools && (
        <>
          <p role="status">{tools.length} tools currently advertised by this deployment.</p>
          <ul style={{ display: "grid", gap: "var(--space-2)", paddingLeft: "1.25rem" }}>
            {tools.map((tool) => (
              <li key={tool.name}>
                <details>
                  <summary><code>{tool.name}</code></summary>
                  <p>{tool.description}</p>
                  <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 320, overflow: "auto" }}>{JSON.stringify(tool.inputSchema, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
