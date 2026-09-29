import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import path from "path";
import fs from "fs";

export type McpTransportMode = "auto" | "stdio" | "sse" | "http";

export interface McpClientConfig {
  transport?: McpTransportMode;
  remoteUrl?: string;
  apiKey?: string;
  localRuntimePath?: string;
  timeoutMs?: number;
}

export interface McpToolResult {
  content: string;
  isError: boolean;
  raw?: unknown;
}

export interface McpSession {
  readonly transport: "stdio" | "sse" | "http";
  callTool(name: string, args?: Record<string, unknown>): Promise<McpToolResult>;
  listTools(): Promise<Array<{ name: string; description?: string }>>;
  close(): Promise<void>;
}

const DEFAULT_REGISTRY_URL =
  process.env.SKILLOS_REGISTRY_URL || "https://founderskillos.xyz";

/**
 * Resolves local MCP runtime executable path if present in local workspace.
 */
function resolveLocalRuntime(): { cmd: string; args: string[] } | null {
  const candidates = [
    path.resolve(__dirname, "../../runtime/dist/index.js"),
    path.resolve(__dirname, "../../../runtime/dist/index.js"),
    path.resolve(process.cwd(), "runtime/dist/index.js"),
    path.resolve(process.cwd(), "../runtime/dist/index.js"),
  ];

  for (const dist of candidates) {
    if (fs.existsSync(dist)) {
      return { cmd: process.execPath, args: [dist] };
    }
  }

  const tsCandidates = [
    path.resolve(__dirname, "../../runtime/src/index.ts"),
    path.resolve(__dirname, "../../../runtime/src/index.ts"),
    path.resolve(process.cwd(), "runtime/src/index.ts"),
  ];

  for (const ts of tsCandidates) {
    if (fs.existsSync(ts)) {
      return { cmd: "npx", args: ["tsx", ts] };
    }
  }

  return null;
}

/**
 * Implementation of McpSession using the official @modelcontextprotocol/sdk Client
 * over persistent StdioClientTransport or SSEClientTransport.
 */
class SdkMcpSession implements McpSession {
  readonly transport: "stdio" | "sse";
  private client: Client;
  private isConnected = false;

  constructor(
    transportType: "stdio" | "sse",
    client: Client,
    private rawTransport: StdioClientTransport | SSEClientTransport
  ) {
    this.transport = transportType;
    this.client = client;
    this.isConnected = true;
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<McpToolResult> {
    if (!this.isConnected) {
      throw new Error("McpSession is closed.");
    }

    try {
      const response = await this.client.callTool({
        name,
        arguments: args,
      });

      const isError = Boolean((response as Record<string, unknown>).isError);
      const contentList = (response as { content?: Array<{ type: string; text?: string }> }).content || [];
      const text =
        contentList.find((c) => c.type === "text")?.text ??
        JSON.stringify(response, null, 2);

      return {
        content: text,
        isError,
        raw: response,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        content: `Tool invocation error: ${msg}`,
        isError: true,
      };
    }
  }

  async listTools(): Promise<Array<{ name: string; description?: string }>> {
    if (!this.isConnected) {
      throw new Error("McpSession is closed.");
    }
    const res = await this.client.listTools();
    return (res.tools || []).map((t) => ({
      name: t.name,
      description: t.description,
    }));
  }

  async close(): Promise<void> {
    if (!this.isConnected) return;
    this.isConnected = false;
    try {
      await this.client.close();
    } catch {
      // Ignore teardown errors
    }
    try {
      await this.rawTransport.close();
    } catch {
      // Ignore teardown errors
    }
  }
}

/**
 * Implementation of McpSession over direct HTTP JSON-RPC 2.0 gateway (/api/mcp).
 * Reuses connection headers and supports multi-call without process spawn overhead.
 */
class HttpMcpSession implements McpSession {
  readonly transport = "http" as const;
  private endpoint: string;
  private apiKey: string;
  private timeoutMs: number;
  private callId = 1;
  private isClosed = false;

  constructor(baseUrl: string, apiKey: string, timeoutMs = 15_000) {
    const cleanUrl = baseUrl.replace(/\/+$/, "");
    this.endpoint = cleanUrl.endsWith("/api/mcp") ? cleanUrl : `${cleanUrl}/api/mcp`;
    this.apiKey = apiKey;
    this.timeoutMs = timeoutMs;
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<McpToolResult> {
    if (this.isClosed) {
      throw new Error("McpSession is closed.");
    }

    const payload = {
      jsonrpc: "2.0",
      id: this.callId++,
      method: "tools/call",
      params: {
        name,
        arguments: args,
      },
    };

    const res = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${this.apiKey}`,
        Connection: "keep-alive",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "(no response body)");
      return {
        content: `HTTP ${res.status}: ${text}`,
        isError: true,
      };
    }

    const data = (await res.json()) as Record<string, unknown>;

    if (data.error) {
      const err = data.error as { code?: number; message?: string };
      return {
        content: `MCP Error [${err.code ?? "unknown"}]: ${err.message ?? "Unknown error"}`,
        isError: true,
        raw: data.error,
      };
    }

    const result = data.result as Record<string, unknown> | undefined;
    const isError = Boolean(result?.isError);
    const contentArr = result?.content as Array<{ type: string; text?: string }> | undefined;
    const text =
      contentArr?.find((c) => c.type === "text")?.text ??
      JSON.stringify(result ?? data, null, 2);

    return {
      content: text,
      isError,
      raw: data.result,
    };
  }

  async listTools(): Promise<Array<{ name: string; description?: string }>> {
    if (this.isClosed) {
      throw new Error("McpSession is closed.");
    }

    const payload = {
      jsonrpc: "2.0",
      id: this.callId++,
      method: "tools/list",
      params: {},
    };

    const res = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${await res.text().catch(() => "")}`);
    }

    const data = (await res.json()) as {
      result?: { tools?: Array<{ name: string; description?: string }> };
      error?: { message?: string };
    };

    if (data.error) {
      throw new Error(data.error.message || "Failed to list tools");
    }

    return data.result?.tools || [];
  }

  async close(): Promise<void> {
    this.isClosed = true;
  }
}

/**
 * Creates a persistent MCP Session. Use this when chaining multiple tool invocations
 * or running multi-turn workflows to eliminate per-call handshake overhead.
 */
export async function createMcpSession(config: McpClientConfig = {}): Promise<McpSession> {
  const remoteUrl = config.remoteUrl || DEFAULT_REGISTRY_URL;
  const apiKey = config.apiKey || process.env.SKILLOS_API_KEY || "";
  const timeoutMs = config.timeoutMs || 15_000;

  // Determine transport
  let mode: McpTransportMode = config.transport || "auto";

  if (mode === "auto") {
    if (process.env.SKILLOS_MCP_MODE === "stdio") {
      mode = "stdio";
    } else if (remoteUrl.includes("/sse") || remoteUrl.endsWith(":8080/sse")) {
      mode = "sse";
    } else {
      mode = "http";
    }
  }

  if (mode === "stdio") {
    const runtime = resolveLocalRuntime();
    if (!runtime) {
      throw new Error(
        "Local MCP runtime not found. Build the runtime (cd runtime && npm run build) or specify remote transport."
      );
    }

    const transport = new StdioClientTransport({
      command: runtime.cmd,
      args: runtime.args,
      env: { ...process.env, FORCE_COLOR: "0" } as Record<string, string>,
    });

    const client = new Client(
      { name: "SkillOS Labs Inc-cli", version: "1.3.2" },
      { capabilities: {} }
    );

    await client.connect(transport);
    return new SdkMcpSession("stdio", client, transport);
  }

  if (mode === "sse") {
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const sseUrl = new URL(remoteUrl.includes("/sse") ? remoteUrl : `${remoteUrl}/sse`);
    const transport = new SSEClientTransport(sseUrl, {
      requestInit: { headers },
    });

    const client = new Client(
      { name: "SkillOS Labs Inc-cli", version: "1.3.2" },
      { capabilities: {} }
    );

    await client.connect(transport);
    return new SdkMcpSession("sse", client, transport);
  }

  // mode === "http" (default remote gateway)
  if (!apiKey) {
    throw new Error(
      "SKILLOS_API_KEY is not set. Set it via environment or pass --api-key sk_..."
    );
  }

  return new HttpMcpSession(remoteUrl, apiKey, timeoutMs);
}

/**
 * Single-shot tool invocation helper. Manages session setup and teardown automatically.
 */
export async function executeMcpTool(
  toolName: string,
  args: Record<string, unknown>,
  config: McpClientConfig = {}
): Promise<McpToolResult> {
  const session = await createMcpSession(config);
  try {
    return await session.callTool(toolName, args);
  } finally {
    await session.close();
  }
}
