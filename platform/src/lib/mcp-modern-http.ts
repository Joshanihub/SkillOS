import {
  createMcpHandler,
  fromJsonSchema,
  isLegacyRequest,
  McpServer,
  type CallToolResult,
  type JsonSchemaType,
  type McpHttpHandler,
  type ToolAnnotations,
} from "@modelcontextprotocol/server";

export interface ModernMcpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: ToolAnnotations & { title: string };
}

export type ModernMcpToolInvoker = (
  requestInfo: Request | undefined,
  toolName: string,
  arguments_: Record<string, unknown>,
) => Promise<CallToolResult>;

/**
 * Adapt the current tool catalog to the official modern MCP HTTP server.
 * Authorization remains the responsibility of the caller that invokes each
 * tool; the SDK deliberately does not inspect bearer tokens or origins.
 */
export function createModernMcpHandler(
  tools: ModernMcpToolDefinition[],
  invokeTool: ModernMcpToolInvoker,
  onError?: (error: Error) => void,
): McpHttpHandler {
  return createMcpHandler(({ requestInfo }) => {
    const server = new McpServer(
      { name: "skillos-mcp-gateway", version: "3.1.0" },
      { capabilities: { tools: { listChanged: false } } },
    );

    for (const tool of tools) {
      server.registerTool(
        tool.name,
        {
          title: tool.annotations.title,
          description: tool.description,
          inputSchema: fromJsonSchema<Record<string, unknown>>(tool.inputSchema as JsonSchemaType),
          annotations: tool.annotations,
        },
        (arguments_) => invokeTool(requestInfo, tool.name, arguments_ as Record<string, unknown>),
      );
    }

    return server;
  }, {
    legacy: "reject",
    ...(onError ? { onerror: onError } : {}),
  });
}

/** Use the SDK's classifier so the legacy and modern routes cannot disagree. */
export async function isLegacyMcpRequest(request: Request): Promise<boolean> {
  return isLegacyRequest(request);
}
