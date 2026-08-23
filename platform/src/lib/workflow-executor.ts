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
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new WorkflowExecutionError(
      "No LLM provider configured. Set OPENAI_API_KEY in your environment.",
      { workflowId: context.workflowId, step: context.skillName }
    );
  }

  const inputTokens = approxTokens(systemPrompt) + approxTokens(userPrompt);
  process.stderr.write(
    `[SkillOS Executor] LLM call: skill=${context.skillName} ` +
    `input≈${inputTokens}tk cumulative≈${context.cumulativeTokens}tk\n`
  );

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(60_000),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new WorkflowExecutionError(
      `OpenAI API error: ${data.error?.message ?? response.statusText}`,
      { workflowId: context.workflowId, step: context.skillName }
    );
  }

  const output: string = data.choices[0].message.content ?? "";
  const outputTokens = approxTokens(output);

  process.stderr.write(
    `[SkillOS Executor] LLM response: skill=${context.skillName} ` +
    `output≈${outputTokens}tk total_this_call≈${inputTokens + outputTokens}tk\n`
  );

  return { output, tokensUsed: inputTokens + outputTokens };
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
      const definition = JSON.parse(run.workflow.definition) as {
        trigger?: string;
        skills?: string[];
        outcome?: string;
        delivery?: "slack";
      };
      const runInput = run.input ? JSON.parse(run.input) : {};
      const skillsToRun = definition.skills ?? [];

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
            { workflowId: run.id, step: skillName }
          );
        }

        const { output, tokensUsed } = await runLLM(systemContent, currentContext, {
          workflowId: run.id,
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

  // Clean up MCP connection after the batch
  try { await transport?.close(); } catch (_) {}

  return results;
}