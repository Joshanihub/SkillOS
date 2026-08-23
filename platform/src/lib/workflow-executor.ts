import "server-only";

import { decryptConnectorConfig } from "./connector-crypto";
import { prisma } from "./prisma";
import type { ExecutorResult, WorkflowArtifact } from "./grounded-types";
import { matchesGitHubSignature } from "./workflow-signature";

export function verifyGitHubSignature(payload: string, signature: string | null): boolean {
  return matchesGitHubSignature(payload, process.env.GITHUB_WEBHOOK_SECRET, signature);
}

async function postToSlack(userId: string, text: string): Promise<WorkflowArtifact> {
  const slack = await prisma.connector.findUnique({ where: { slug: "slack" } });
  if (!slack) throw new Error("Slack is not available in the connector catalog.");
  const connection = await prisma.userConnector.findUnique({ where: { userId_connectorId: { userId, connectorId: slack.id } } });
  if (!connection || connection.revokedAt) throw new Error("Connect Slack before approving delivery.");
  const config = decryptConnectorConfig(connection.encryptedConfig);
  const response = await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.secret}`, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ channel: process.env.SLACK_DEFAULT_CHANNEL, text }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; ts?: string };
  if (!response.ok || !body.ok) throw new Error(body.error ?? "Slack rejected the delivery.");
  return { kind: "delivery_receipt", content: `Slack delivery ${body.ts ?? "accepted"}`, createdAt: new Date().toISOString() };
}

export async function processQueuedWorkflowRuns(limit = 10): Promise<ExecutorResult[]> {
  const queued = await prisma.workflowRun.findMany({ where: { status: "queued" }, orderBy: { createdAt: "asc" }, take: limit, include: { workflow: true } });
  const results: ExecutorResult[] = [];
  for (const run of queued) {
    const claimed = await prisma.workflowRun.updateMany({ where: { id: run.id, status: "queued" }, data: { status: "running", startedAt: new Date() } });
    if (!claimed.count) continue;
    const attempt = await prisma.workflowRunAttempt.count({ where: { runId: run.id } }) + 1;
    await prisma.workflowRunAttempt.create({ data: { runId: run.id, attempt, status: "claimed" } });
    try {
      const definition = JSON.parse(run.workflow.definition) as { outcome?: string; delivery?: "slack" };
      const draft: WorkflowArtifact = { kind: "slack_draft", content: definition.outcome ?? run.workflow.description ?? "Workflow completed without a configured outcome.", createdAt: new Date().toISOString() };
      const artifacts = [draft];
      if (definition.delivery === "slack") artifacts.push(await postToSlack(run.workflow.userId, draft.content));
      await prisma.$transaction([
        prisma.workflowRun.update({ where: { id: run.id }, data: { status: "succeeded", output: JSON.stringify(artifacts), finishedAt: new Date() } }),
        prisma.workflowRunAttempt.update({ where: { runId_attempt: { runId: run.id, attempt } }, data: { status: "succeeded", finishedAt: new Date() } }),
        prisma.workflowEvent.create({ data: { runId: run.id, type: "status_changed", message: "Approved workflow completed." } }),
      ]);
      results.push({ status: "succeeded", artifacts });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Workflow execution failed.";
      await prisma.$transaction([
        prisma.workflowRun.update({ where: { id: run.id }, data: { status: "failed", error: message, finishedAt: new Date() } }),
        prisma.workflowRunAttempt.update({ where: { runId_attempt: { runId: run.id, attempt } }, data: { status: "failed", error: message, finishedAt: new Date() } }),
        prisma.workflowEvent.create({ data: { runId: run.id, type: "status_changed", message: `Workflow failed: ${message}` } }),
      ]);
      results.push({ status: "failed", artifacts: [], error: message });
    }
  }
  return results;
}
