import "server-only";

import { isWorkflowMcpSigningKeyConfigured } from "./workflow-mcp-auth";

/**
 * Execution requires an explicit operator decision in addition to the minimum
 * credentials required by the worker. Saving a workflow draft must never make
 * it externally active by accident.
 */
export function isWorkflowExecutionEnabled(): boolean {
  const durableQueueConfigured = process.env.NODE_ENV !== "production" ||
    Boolean(process.env.INNGEST_EVENT_KEY && process.env.INNGEST_SIGNING_KEY);

  return process.env.WORKFLOW_EXECUTION_ENABLED === "true"
    && Boolean(process.env.WORKER_SECRET)
    && Boolean(process.env.MCP_SERVER_URL)
    && isWorkflowMcpSigningKeyConfigured()
    && Boolean(process.env.OPENAI_API_KEY)
    && durableQueueConfigured;
}
