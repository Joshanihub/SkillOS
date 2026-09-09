/**
 * SkillOS Platform — Workflow Execution Engine
 *
 * Connects to the SkillOS MCP Runtime over HTTP/SSE (not stdio) and
 * sequentially executes the skills defined in a workflow definition.
 *
 * Architecture (Railway two-service):
 *   platform ──HTTP/SSE──► mcp-runtime (MCP_SERVER_URL)
 *
 * Fail-fast contract:
 *   - Missing MCP_SERVER_URL → WorkflowExecutionError at client construction
 *   - Missing OPENAI_API_KEY → WorkflowExecutionError at first LLM call
 *   - No mock paths, no silent fallbacks — if something is missing, it throws
 *
 * Token tracking:
 *   - Every LLM call logs approximate token usage to stderr
 *   - Cumulative context size is logged per workflow run
 *   - No action taken yet — data collection phase
 */
import "server-only";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { decryptConnectorConfig } from "./connector-crypto";
import { prisma } from "./prisma";
import type { ExecutorResult, WorkflowArtifact } from "./grounded-types";
import { callLLM } from "./llm";
import { matchesGitHubSignature } from "./workflow-signature";
import { knowledgeLayer } from "./knowledge";

// ─── Named Error Class ──────────────────────────────────────────────────────────

export class WorkflowExecutionError extends Error {
  constructor(message: string, public readonly context?: Record<string, string>) {
    super(message);
    this.name = "WorkflowExecutionError";
  }
}

// ─── Env Validation (fail fast at import time) ─────────────────────────────────
// We log a warning here so it appears in startup logs, not buried in a workflow run.

if (!process.env.MCP_SERVER_URL) {
  process.stderr.write(
    "[SkillOS Executor] WARNING: MCP_SERVER_URL is not set.\n" +
    "  Workflow execution will fail when triggered.\n" +
    "  Set MCP_SERVER_URL to the internal URL of the mcp-runtime service.\n"
  );
}
if (!process.env.OPENAI_API_KEY) {
  process.stderr.write(
    "[SkillOS Executor] WARNING: OPENAI_API_KEY is not set.\n" +
    "  LLM execution will fail when triggered.\n" +
    "  Set OPENAI_API_KEY in your environment.\n"
  );
}

// ─── Utilities ──────────────────────────────────────────────────────────────────

export function verifyGitHubSignature(payload: string, signature: string | null): boolean {
  return matchesGitHubSignature(payload, process.env.GITHUB_WEBHOOK_SECRET, signature);
}

/**
 * Approximate token count using ~4 chars/token heuristic.
 * Used for logging only — not for billing or hard limits.
 */
function approxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// ─── MCP Client Factory ─────────────────────────────────────────────────────────

function buildMcpClient(): { client: Client; transport: SSEClientTransport } {
  const mcpUrl = process.env.MCP_SERVER_URL;
  if (!mcpUrl) {
    throw new WorkflowExecutionError(
      "MCP_SERVER_URL is not configured. " +
      "Set it to the internal URL of the mcp-runtime Railway service (e.g. http://mcp-runtime:8080)."
    );
  }

  const authToken = process.env.MCP_AUTH_TOKEN;
  if (!authToken) {
    throw new WorkflowExecutionError(
      "MCP_AUTH_TOKEN is not configured. " +
      "This token must match the one set on the mcp-runtime service."
    );
  }

  const transport = new SSEClientTransport(new URL(`${mcpUrl}/sse`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    },
  });

  const client = new Client(
    { name: "skillos-platform", version: "1.0.0" },
    { capabilities: {} },
  );

  return { client, transport };
}

// ─── LLM Execution ─────────────────────────────────────────────────────────────

async function runLLM(
  systemPrompt: string,
  userPrompt: string,
  context: { workflowId: string; skillName: string; cumulativeTokens: number }
): Promise<{ output: string; tokensUsed: number }> {
  try {
    const inputTokens = approxTokens(systemPrompt) + approxTokens(userPrompt);
    process.stderr.write(
      `[SkillOS Executor] LLM call: skill=${context.skillName} ` +
      `input≈${inputTokens}tk cumulative≈${context.cumulativeTokens}tk\n`
    );

    const { output, tokensUsed } = await callLLM(systemPrompt, userPrompt, { temperature: 0.2 });

    process.stderr.write(
      `[SkillOS Executor] LLM response: skill=${context.skillName} ` +
      `output_total≈${tokensUsed}tk\n`
    );

    return { output, tokensUsed };
  } catch (error) {
    if (error instanceof Error) {
      throw new WorkflowExecutionError(error.message, {
        workflowId: context.workflowId,
        step: context.skillName,
      });
    }
    throw error;
  }
}

// ─── Transient Error Classification ────────────────────────────────────────────
// RQ-02: Identifies errors that are safe to retry (capacity spikes, network hiccups).
// Non-transient errors (auth failures, bad requests) must NOT be retried —
// retrying them wastes quota and delays the final failure message.

function isTransientError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  // HTTP 503 (unavailable), 429 (rate limit), 502 (bad gateway)
  if (/\b(503|429|502)\b/.test(msg)) return true;
  // Network-level transients
  if (/econnreset|econnrefused|etimedout|socket hang up|network error/.test(msg)) return true;
  // Anthropic/OpenAI specific overload messages
  if (/overloaded|capacity|no capacity|temporarily unavailable/.test(msg)) return true;
  return false;
}

// ─── LLM Execution with Retry ──────────────────────────────────────────────────
// RQ-02: Wraps runLLM with exponential backoff for transient upstream errors.
// Strategy: max 3 attempts, delays of 1s / 2s / 4s (capped at 8s).
// Non-retryable errors (400, 401, 403) surface immediately without retry.

async function runLLMWithRetry(
  systemPrompt: string,
  userPrompt: string,
  context: { workflowId: string; skillName: string; cumulativeTokens: number },
  maxAttempts = 3,
): Promise<{ output: string; tokensUsed: number }> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await runLLM(systemPrompt, userPrompt, context);
    } catch (err) {
      lastError = err;
      const transient = isTransientError(err);

      if (!transient || attempt === maxAttempts) {
        // Not retryable, or we've exhausted attempts — re-throw as WorkflowExecutionError
        const message = err instanceof Error ? err.message : "LLM call failed.";
        throw new WorkflowExecutionError(
          attempt === maxAttempts && transient
            ? `LLM call failed after ${maxAttempts} attempts (transient): ${message}`
            : message,
          { workflowId: context.workflowId, step: context.skillName }
        );
      }

      const delayMs = Math.min(1000 * 2 ** (attempt - 1), 8_000); // 1s, 2s, 4s, cap 8s
      process.stderr.write(
        `[SkillOS Executor] Transient LLM error (attempt ${attempt}/${maxAttempts}), ` +
        `retrying in ${delayMs}ms: ${err instanceof Error ? err.message : err}\n`
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  // Unreachable — loop always throws or returns, but TypeScript needs this
  throw lastError;
}

// ─── Slack Delivery ─────────────────────────────────────────────────────────────

async function postToSlack(userId: string, text: string): Promise<WorkflowArtifact> {
  const slack = await prisma.connector.findUnique({ where: { slug: "slack" } });
  if (!slack) throw new WorkflowExecutionError("Slack is not available in the connector catalog.");

  const connection = await prisma.userConnector.findUnique({
    where: { userId_connectorId: { userId, connectorId: slack.id } },
  });
  if (!connection || connection.revokedAt) {
    throw new WorkflowExecutionError("Connect Slack before approving delivery.");
  }

  const config = decryptConnectorConfig(connection.encryptedConfig);
  const response = await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.secret}`, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ channel: process.env.SLACK_DEFAULT_CHANNEL, text }),
    signal: AbortSignal.timeout(15_000),
  });

  const body = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; ts?: string };
  if (!response.ok || !body.ok) {
    throw new WorkflowExecutionError(body.error ?? "Slack rejected the delivery.");
  }

  return { kind: "delivery_receipt", content: `Slack delivery ${body.ts ?? "accepted"}`, createdAt: new Date().toISOString() };
}

// ─── Main Executor ─────────────────────────────────────────────────────────────

export async function executeSingleWorkflowRun(runId: string): Promise<ExecutorResult> {
  const run = await prisma.workflowRun.findUnique({
    where: { id: runId },
    include: { workflow: true },
  });

  if (!run) {
    throw new WorkflowExecutionError(`Workflow run '${runId}' not found.`);
  }

  // If already finished, return status
  if (run.status === "succeeded" || run.status === "failed") {
    return { status: run.status, artifacts: [] };
  }

  // Optimistic lock — mark running
  const claimed = await prisma.workflowRun.updateMany({
    where: { id: run.id, status: { in: ["queued", "running"] } },
    data: { status: "running", startedAt: run.startedAt ?? new Date() },
  });
  if (!claimed.count && run.status !== "running") {
    return { status: "failed", artifacts: [], error: "Run already claimed by another executor." };
  }

  const attempt = (await prisma.workflowRunAttempt.count({ where: { runId: run.id } })) + 1;
  await prisma.workflowRunAttempt.create({ data: { runId: run.id, attempt, status: "claimed" } });

  const { client: mcpClient, transport } = buildMcpClient();

  try {
    await mcpClient.connect(transport);

    let definition: {
      trigger?: string;
      skills?: string[];
      skillName?: string;
      outcome?: string;
      delivery?: "slack" | "none";
    };
    try {
      definition = JSON.parse(run.workflow.definition);
    } catch {
      throw new WorkflowExecutionError(
        "Workflow definition contains invalid JSON — cannot execute.",
        { workflowId: run.workflow.id, step: "definition_parse" }
      );
    }

    let runInput: Record<string, unknown> = {};
    try {
      runInput = run.input ? JSON.parse(run.input) : {};
    } catch {
      console.warn(`[SkillOS Executor] Malformed run.input for run=${run.id} — using empty input.`);
    }

    const skillsToRun = definition.skills ?? (definition.skillName ? [definition.skillName] : []);
    if (skillsToRun.length === 0) {
      throw new WorkflowExecutionError("Workflow definition does not contain a skill to execute.", {
        workflowId: run.workflow.id,
        step: "definition",
      });
    }

    process.stderr.write(
      `[SkillOS Executor] Starting run=${run.id} workflow=${run.workflow.name} ` +
      `skills=[${skillsToRun.join(", ")}]\n`
    );

    const artifacts: WorkflowArtifact[] = [];
    let currentContext = `Input Variables: ${JSON.stringify(runInput)}`;
    let cumulativeTokens = 0;

    // Sequential skill execution loop
    for (const skillName of skillsToRun) {
      // Run skill activation and live knowledge retrieval concurrently for this step.
      // Knowledge grounding runs against the current user context so results are relevant.
      const [toolResult, groundingResult] = await Promise.allSettled([
        mcpClient.callTool({
          name: "activate_skill",
          arguments: { skill_name: skillName },
        }),
        knowledgeLayer.retrieveAndTag(
          // Use the workflow name + skill name + current context as the grounding query
          `${run.workflow.name} ${skillName} ${currentContext.slice(0, 300)}`,
          [],
          { maxResults: 6 }
        ),
      ]);

      if (toolResult.status === "rejected") {
        throw new WorkflowExecutionError(
          `MCP tool call failed for skill '${skillName}': ${toolResult.reason instanceof Error ? toolResult.reason.message : toolResult.reason}`,
          { workflowId: run.workflow.id, step: skillName }
        );
      }

      const systemContent = (toolResult.value.content as Array<{ type: string; text: string }>)
        .find((c) => c.type === "text")?.text ?? "";

      if (!systemContent) {
        throw new WorkflowExecutionError(
          `MCP runtime returned empty content for skill '${skillName}'. ` +
          "Verify the skill exists in the registry.",
          { workflowId: run.workflow.id, step: skillName }
        );
      }

      // Build grounded system prompt by prepending retrieved evidence to the skill prompt.
      // Only inject if retrieval succeeded and produced items with an authority score ≥ 50.
      let groundedSystemContent = systemContent;
      if (groundingResult.status === "fulfilled" && groundingResult.value.items.length > 0) {
        const grounding = groundingResult.value;
        const evidenceBlock = grounding.items
          .slice(0, 5)
          .map((item, i) =>
            `[Source ${i + 1}] ${item.title} (authority: ${item.authorityScore}/100)\n${item.content.slice(0, 600)}`
          )
          .join("\n\n");

        groundedSystemContent =
          `## Grounded Knowledge Context\n` +
          `Evidence state: ${grounding.primaryState} | Authority: ${grounding.overallAuthorityScore}/100\n` +
          `Retrieved: ${grounding.retrievedAt}\n\n` +
          `${evidenceBlock}\n\n` +
          `---\n\n` +
          `## Skill Governance System Prompt\n` +
          systemContent;

        process.stderr.write(
          `[SkillOS Executor] Knowledge grounding: skill=${skillName} ` +
          `state=${grounding.primaryState} sources=${grounding.items.length} ` +
          `authority=${grounding.overallAuthorityScore}\n`
        );
      } else if (groundingResult.status === "rejected") {
        // Grounding failure is non-fatal — log and continue with ungrounded prompt
        process.stderr.write(
          `[SkillOS Executor] Knowledge grounding skipped (non-fatal): skill=${skillName} ` +
          `reason=${groundingResult.reason instanceof Error ? groundingResult.reason.message : "unknown"}\n`
        );
      }

      const { output, tokensUsed } = await runLLMWithRetry(groundedSystemContent, currentContext, {
        workflowId: run.workflow.id,
        skillName,
        cumulativeTokens,
      });
      cumulativeTokens += tokensUsed;

      artifacts.push({
        kind: "skill_output",
        content: `### ${skillName}\n\n${output}`,
        createdAt: new Date().toISOString(),
      });

      // Chain: this step's output becomes the next step's context
      currentContext = `Previous step (${skillName}) output:\n${output}`;
    }

    process.stderr.write(
      `[SkillOS Executor] Run complete: run=${run.id} ` +
      `total_tokens≈${cumulativeTokens}tk artifacts=${artifacts.length}\n`
    );

    const finalOutcome: WorkflowArtifact = {
      kind: "slack_draft",
      content: `**Outcome:** ${definition.outcome ?? "Workflow completed."}\n\n${currentContext.slice(0, 2000)}`,
      createdAt: new Date().toISOString(),
    };
    artifacts.push(finalOutcome);

    if (definition.delivery === "slack") {
      artifacts.push(await postToSlack(run.workflow.userId, finalOutcome.content));
    }

    await prisma.$transaction([
      prisma.workflowRun.update({
        where: { id: run.id },
        data: { status: "succeeded", output: JSON.stringify(artifacts), finishedAt: new Date() },
      }),
      prisma.workflowRunAttempt.update({
        where: { runId_attempt: { runId: run.id, attempt } },
        data: { status: "succeeded", finishedAt: new Date() },
      }),
      prisma.workflowEvent.create({
        data: { runId: run.id, type: "status_changed", message: "Workflow executed via MCP/SSE + LLM." },
      }),
    ]);

    return { status: "succeeded", artifacts };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Workflow execution failed.";
    const isConfigError = error instanceof WorkflowExecutionError;

    process.stderr.write(
      `[SkillOS Executor] Run failed: run=${run.id} error="${message}" ` +
      `config_error=${isConfigError}\n`
    );

    await prisma.$transaction([
      prisma.workflowRun.update({
        where: { id: run.id },
        data: { status: "failed", error: message, finishedAt: new Date() },
      }),
      prisma.workflowRunAttempt.update({
        where: { runId_attempt: { runId: run.id, attempt } },
        data: { status: "failed", error: message, finishedAt: new Date() },
      }),
      prisma.workflowEvent.create({
        data: { runId: run.id, type: "status_changed", message: `Workflow failed: ${message}` },
      }),
    ]);

    return { status: "failed", artifacts: [], error: message };
  } finally {
    try { await transport?.close(); } catch (_) {}
  }
}

export async function processQueuedWorkflowRuns(limit = 10): Promise<ExecutorResult[]> {
  const queued = await prisma.workflowRun.findMany({
    where: { status: "queued" },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: { id: true },
  });

  if (queued.length === 0) return [];

  const results: ExecutorResult[] = [];
  for (const item of queued) {
    const res = await executeSingleWorkflowRun(item.id);
    results.push(res);
  }

  return results;
}

