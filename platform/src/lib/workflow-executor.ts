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

export async function processQueuedWorkflowRuns(limit = 10): Promise<ExecutorResult[]> {
  const queued = await prisma.workflowRun.findMany({
    where: { status: "queued" },
    orderBy: { createdAt: "asc" },
    take: limit,
    include: { workflow: true },
  });

  if (queued.length === 0) return [];

  // Build and connect MCP client once for this batch
  const { client: mcpClient, transport } = buildMcpClient();
  
  try {
    await mcpClient.connect(transport);
    const results: ExecutorResult[] = [];

  for (const run of queued) {
    // Optimistic lock — skip if another worker claimed this run
    const claimed = await prisma.workflowRun.updateMany({
      where: { id: run.id, status: "queued" },
      data: { status: "running", startedAt: new Date() },
    });
    if (!claimed.count) continue;

    const attempt = (await prisma.workflowRunAttempt.count({ where: { runId: run.id } })) + 1;
    await prisma.workflowRunAttempt.create({ data: { runId: run.id, attempt, status: "claimed" } });

    try {
      // SCAN-E: JSON.parse throws on malformed input. Wrap each parse separately
      // so definition failures are fatal (named error) and input failures are not.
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
        // Malformed run input — proceed with empty input rather than failing the run.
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
        // Fetch the skill's governance system prompt from MCP
        const toolResult = await mcpClient.callTool({
          name: "activate_skill",
          arguments: { skill_name: skillName },
        });

        const systemContent = (toolResult.content as Array<{ type: string; text: string }>)
          .find((c) => c.type === "text")?.text ?? "";

        if (!systemContent) {
          throw new WorkflowExecutionError(
            `MCP runtime returned empty content for skill '${skillName}'. ` +
            "Verify the skill exists in the registry.",
            { workflowId: run.workflow.id, step: skillName }
          );
        }

        const { output, tokensUsed } = await runLLMWithRetry(systemContent, currentContext, {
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

      results.push({ status: "succeeded", artifacts });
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

      results.push({ status: "failed", artifacts: [], error: message });
    }
  }

  return results;

  } finally {
    // Clean up MCP connection after the batch — prevents connection leaks!
    try { await transport?.close(); } catch (_) {}
  }
}
