import "server-only";

import { ModelProviderNotConfiguredError } from "./adapters";
import { resolveLlmCallConfiguration } from "./llm";
import { isWorkflowMcpSigningKeyConfigured } from "./workflow-mcp-auth";
import { resolveMcpEndpoint } from "./mcp-endpoint";

export type WorkflowModelProviderReadiness =
  | { available: true; provider: string }
  | {
      available: false;
      code: "MODEL_PROVIDER_NOT_CONFIGURED" | "MODEL_CONFIGURATION_UNAVAILABLE";
      message: string;
    };

/**
 * Execution requires an explicit operator decision in addition to the minimum
 * shared infrastructure required by the worker. Provider credentials are
 * checked for the run owner separately; this global gate must not assume one
 * provider such as OpenAI is the only supported route.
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
    && durableQueueConfigured;
}

/**
 * Resolve the model adapter for the actual workflow owner without making a
 * provider request. Saved credential lookup/decryption failures stay distinct
 * from a genuinely unconfigured provider so callers can fail closed accurately.
 */
export async function checkWorkflowModelProviderReadiness(
  userId: string,
): Promise<WorkflowModelProviderReadiness> {
  if (typeof userId !== "string" || userId.trim().length === 0) {
    return {
      available: false,
      code: "MODEL_CONFIGURATION_UNAVAILABLE",
      message: "The workflow owner could not be identified. No workflow run was created.",
    };
  }

  try {
    const { adapter } = await resolveLlmCallConfiguration({ userId });
    if (!adapter.isConfigured()) {
      return {
        available: false,
        code: "MODEL_PROVIDER_NOT_CONFIGURED",
        message: "No configured model provider is available for this account. Select a configured provider or save its personal credential before running workflows.",
      };
    }
    return { available: true, provider: adapter.provider };
  } catch (error) {
    if (error instanceof ModelProviderNotConfiguredError) {
      return {
        available: false,
        code: "MODEL_PROVIDER_NOT_CONFIGURED",
        message: "No configured model provider is available for this account. Select a configured provider or save its personal credential before running workflows.",
      };
    }

    console.error("[workflow-execution] model provider readiness check failed", {
      component: "workflow-execution",
      check: "owner-model-provider-readiness",
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return {
      available: false,
      code: "MODEL_CONFIGURATION_UNAVAILABLE",
      message: "Model settings or saved credentials could not be checked. No workflow run was created; retry after storage is available.",
    };
  }
}
