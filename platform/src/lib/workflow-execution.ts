import "server-only";

/**
 * Execution requires an explicit operator decision in addition to the minimum
 * credentials required by the worker. Saving a workflow draft must never make
 * it externally active by accident.
 */
export function isWorkflowExecutionEnabled(): boolean {
  return process.env.WORKFLOW_EXECUTION_ENABLED === "true"
    && Boolean(process.env.WORKER_SECRET)
    && Boolean(process.env.MCP_SERVER_URL)
    && Boolean(process.env.MCP_AUTH_TOKEN)
    && Boolean(process.env.OPENAI_API_KEY);
}
