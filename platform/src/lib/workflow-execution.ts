import "server-only";

import { isWorkflowMcpSigningKeyConfigured } from "./workflow-mcp-auth";
import { resolveMcpEndpoint } from "./mcp-endpoint";

/**
 * Execution requires an explicit operator decision in addition to the minimum
 * credentials required by the worker. Saving a workflow draft must never make
 * it externally active by accident.
 */
export function isWorkflowExecutionEnabled(): boolean {
  const isProduction = process.env.NODE_ENV === "production";
  const durableQueueConfigured = !isProduction ||
    Boolean(process.env.INNGEST_EVENT_KEY && process.env.INNGEST_SIGNING_KEY);
  const mcpEndpointConfigured = resolveMcpEndpoint({
    configuredUrl: process.env.MCP_SERVER_URL,
    publicBaseUrl: process.env.NEXT_PUBLIC_URL,
    useSameOriginDefault: isProduction,
  }).ok;

  return process.env.WORKFLOW_EXECUTION_ENABLED === "true"
    && Boolean(process.env.WORKER_SECRET)
    && mcpEndpointConfigured
    && isWorkflowMcpSigningKeyConfigured()
    && Boolean(process.env.OPENAI_API_KEY)
    && durableQueueConfigured;
}
