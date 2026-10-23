/**
 * SkillOS Labs Inc Platform — Workflow Execution Engine
 *
 * Connects to the SkillOS Labs Inc MCP endpoint over Streamable HTTP and
 * Executes persisted workflow graphs and preserves sequential semantics for legacy definitions.
 *
 * Architecture (stateless Vercel endpoint):
 *   workflow worker ──Streamable HTTP──► /api/mcp (MCP_SERVER_URL)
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
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { decryptConnectorConfig } from "./connector-crypto";
import { prisma } from "./prisma";
import type { ExecutorResult, WorkflowArtifact } from "./grounded-types";
import { callLLM } from "./llm";
import { matchesGitHubSignature } from "./workflow-signature";
import { knowledgeLayer } from "./knowledge";
import { createWorkflowMcpToken, isWorkflowMcpSigningKeyConfigured, type WorkflowMcpAuthorizationContext } from "./workflow-mcp-auth";
import { createWorkflowRunQuotaChecker } from "./workflow-run-quota";
import { getWorkflowExecutionFingerprint, readWorkflowRunRevisionFingerprint } from "./workflow-approval";
import { getDurableKillSwitchStatus } from "./agent-passport/durable-kill-switch-store";
import {
  boundWorkflowStageContext,
  executeWorkflowGraph,
  normalizeWorkflowGraph,
  parseWorkflowRunInput,
  WorkflowGraphValidationError,
  type WorkflowGraph,
  type WorkflowGraphStageInput,
  type WorkflowTopology,
} from "./workflow-graph";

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
  console.error(
    "[SkillOS Labs Inc Executor] WARNING: MCP_SERVER_URL is not set.\n" +
    "  Workflow execution will fail when triggered.\n" +
    "  Set MCP_SERVER_URL to the absolute HTTPS MCP endpoint ending in /api/mcp.\n"
  );
}
if (!isWorkflowMcpSigningKeyConfigured()) {
  console.error(
    "[SkillOS Labs Inc Executor] WARNING: AUTH_SECRET or NEXTAUTH_SECRET is missing or too short.\n" +
    "  Workflow execution will fail when triggered.\n" +
    "  Configure a high-entropy Auth.js signing secret of at least 32 bytes.\n"
  );
}
if (!process.env.OPENAI_API_KEY) {
  console.error(
    "[SkillOS Labs Inc Executor] WARNING: OPENAI_API_KEY is not set.\n" +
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

function getWorkflowMcpEndpoint(): URL {
  const configuredUrl = process.env.MCP_SERVER_URL;
  if (!configuredUrl) {
    throw new WorkflowExecutionError(
      "MCP_SERVER_URL is not configured. " +
      "Set it to the absolute HTTPS MCP endpoint ending in /api/mcp."
    );
  }

  let endpoint: URL;
  try {
    endpoint = new URL(configuredUrl);
  } catch {
    throw new WorkflowExecutionError(
      "MCP_SERVER_URL must be an absolute URL ending in /api/mcp."
    );
  }

  const isLocalHost = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  if (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && isLocalHost)) {
    throw new WorkflowExecutionError("MCP_SERVER_URL must use HTTPS; plain HTTP is allowed only for localhost development.");
  }

  if (!isLocalHost) {
    const applicationOrigin = new URL(process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz").origin;
    if (endpoint.origin !== applicationOrigin) {
      throw new WorkflowExecutionError("MCP_SERVER_URL must use the SkillOS application origin so workflow authorization tokens stay within the trusted service.");
    }
  }

  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new WorkflowExecutionError("MCP_SERVER_URL must not contain credentials, a query string, or a fragment.");
  }

  endpoint.pathname = endpoint.pathname.replace(/\/+$/, "");
  if (endpoint.pathname !== "/api/mcp") {
    throw new WorkflowExecutionError("MCP_SERVER_URL must point directly to the /api/mcp endpoint.");
  }

  return endpoint;
}

export function buildWorkflowMcpClient(
  authorizationContext: WorkflowMcpAuthorizationContext,
  fetchImplementation: typeof fetch = fetch,
): { client: Client; transport: StreamableHTTPClientTransport } {
  const endpoint = getWorkflowMcpEndpoint();
  const authorizedFetch: typeof fetch = async (input, init) => {
    const requestUrl = input instanceof Request
      ? new URL(input.url)
      : new URL(input instanceof URL ? input.href : input, endpoint);

    if (
      requestUrl.origin !== endpoint.origin ||
      requestUrl.pathname !== endpoint.pathname ||
      requestUrl.search ||
      requestUrl.hash
    ) {
      throw new WorkflowExecutionError("The MCP transport attempted to contact an unexpected URL.");
    }

    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
    const token = await createWorkflowMcpToken(authorizationContext);
    headers.set("Authorization", `Bearer ${token}`);

    return fetchImplementation(input, {
      ...init,
      headers,
      redirect: "error",
    });
  };

  const transport = new StreamableHTTPClientTransport(endpoint, { fetch: authorizedFetch });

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
  context: { workflowId: string; userId: string; skillName: string; cumulativeTokens: number }
): Promise<{ output: string; tokensUsed: number }> {
  try {
    const inputTokens = approxTokens(systemPrompt) + approxTokens(userPrompt);
    console.error(
      `[SkillOS Labs Inc Executor] LLM call: skill=${context.skillName} ` +
      `input≈${inputTokens}tk cumulative≈${context.cumulativeTokens}tk\n`
    );

    const { output, tokensUsed } = await callLLM(systemPrompt, userPrompt, {
      feature: "workflow_execution",
      userId: context.userId,
    });

    console.error(
      `[SkillOS Labs Inc Executor] LLM response: skill=${context.skillName} ` +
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
  context: { workflowId: string; userId: string; skillName: string; cumulativeTokens: number },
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
      console.error(
        `[SkillOS Labs Inc Executor] Transient LLM error (attempt ${attempt}/${maxAttempts}), ` +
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

// ─── Modular Step Functions for Granular Serialization (BQ-04) ──────────────────

export interface InitializedWorkflowRun {
  runId: string;
  workflowId: string;
  workflowName: string;
  userId: string;
  orgId: string | null;
  tenantId: string;
  definition: {
    trigger?: string;
    skills?: string[];
    skillName?: string;
    steps?: string[];
    outcome?: string;
    delivery?: "slack" | "none";
    topology?: WorkflowTopology;
    stages?: WorkflowGraphStageInput[];
  };
  graph: WorkflowGraph;
  hasPersistedGraph: boolean;
  runInput: Record<string, unknown>;
  skillsToRun: string[];
  initialContext: string;
  attempt: number;
}

export async function initializeWorkflowRun(runId: string): Promise<InitializedWorkflowRun> {
  const run = await prisma.workflowRun.findUnique({
    where: { id: runId },
    include: {
      workflow: true,
      events: {
        where: { type: { in: ["queued", "approval_requested"] } },
        orderBy: { createdAt: "asc" },
        take: 1,
      },
    },
  });

  if (!run) {
    throw new WorkflowExecutionError(`Workflow run '${runId}' not found.`);
  }

  if (run.status === "succeeded" || run.status === "failed") {
    throw new WorkflowExecutionError(`Workflow run '${runId}' already terminated with status '${run.status}'.`);
  }

  if (run.status !== "queued") {
    throw new WorkflowExecutionError(`Workflow run '${runId}' is '${run.status}' and cannot be claimed.`);
  }

  // Claim only queued runs. Allowing an already-running row here lets the
  // Inngest runner and the internal worker endpoint execute the same run twice.
  const claimed = await prisma.workflowRun.updateMany({
    where: { id: run.id, status: "queued", workflow: { status: "ready" } },
    data: { status: "running", startedAt: run.startedAt ?? new Date() },
  });
  if (!claimed.count) {
    throw new WorkflowExecutionError("Run already claimed by another executor.");
  }

  const attempt = (await prisma.workflowRunAttempt.count({ where: { runId: run.id } })) + 1;
  await prisma.workflowRunAttempt.create({ data: { runId: run.id, attempt, status: "claimed" } });

  const queuedFingerprint = readWorkflowRunRevisionFingerprint(run.events[0]?.metadata ?? null);
  const currentFingerprint = getWorkflowExecutionFingerprint(run.workflow.definition, run.workflow);
  if (!queuedFingerprint || queuedFingerprint !== currentFingerprint) {
    throw new WorkflowExecutionError(
      "Workflow execution stopped because its definition changed after this run was requested or its request predates revision checks. Create and review a new run.",
      { workflowId: run.workflow.id, step: "workflow_revision_check" },
    );
  }

  let definition: InitializedWorkflowRun["definition"];
  let parsedDefinition: unknown;
  try {
    parsedDefinition = JSON.parse(run.workflow.definition);
  } catch {
    throw new WorkflowExecutionError(
      "Workflow definition contains invalid JSON — cannot execute.",
      { workflowId: run.workflow.id, step: "definition_parse" }
    );
  }
  if (typeof parsedDefinition !== "object" || parsedDefinition === null || Array.isArray(parsedDefinition)) {
    throw new WorkflowExecutionError(
      "Workflow definition must be a JSON object — cannot execute.",
      { workflowId: run.workflow.id, step: "definition_parse" }
    );
  }
  definition = parsedDefinition as InitializedWorkflowRun["definition"];

  let runInput: Record<string, unknown>;
  try {
    runInput = parseWorkflowRunInput(run.input);
  } catch (error) {
    throw new WorkflowExecutionError(
      `Workflow run input is invalid: ${error instanceof Error ? error.message : "expected a JSON object"}.`,
      { workflowId: run.workflow.id, step: "run_input_validation" },
    );
  }

  const hasPersistedGraph = Array.isArray(definition.stages);
  let graph: WorkflowGraph;
  try {
    if (hasPersistedGraph) {
      if (!definition.topology) throw new WorkflowGraphValidationError("Saved workflow graph is missing its topology.");
      graph = normalizeWorkflowGraph(definition.stages!, definition.topology);
      const graphSkills = graph.stages.map((stage) => stage.skillName);
      for (const legacySkills of [definition.skills, definition.steps]) {
        if (legacySkills && (legacySkills.length !== graphSkills.length || legacySkills.some((skill, index) => skill !== graphSkills[index]))) {
          throw new WorkflowGraphValidationError("Saved graph stages do not match the compatibility skill sequence.");
        }
      }
      if (definition.skillName && definition.skillName !== graphSkills[0]) {
        throw new WorkflowGraphValidationError("Saved graph's first stage does not match skillName.");
      }
    } else {
      const legacySkills = definition.skills ?? definition.steps ?? (definition.skillName ? [definition.skillName] : []);
      if (!Array.isArray(legacySkills) || legacySkills.length === 0 || legacySkills.some((skill) => typeof skill !== "string" || skill.trim().length === 0)) {
        throw new WorkflowGraphValidationError("Workflow definition does not contain a valid skill sequence.");
      }
      graph = normalizeWorkflowGraph(legacySkills.map((skillName, index) => ({
        id: `legacy_${index + 1}`,
        skillName,
        purpose: `Execute ${skillName} as a legacy sequential workflow stage.`,
        dependsOn: index === 0 ? [] : [`legacy_${index}`],
      })), "linear");
    }
  } catch (error) {
    throw new WorkflowExecutionError(
      `Workflow graph is invalid: ${error instanceof Error ? error.message : "validation failed"}.`,
      { workflowId: run.workflow.id, step: "definition_graph_validation" },
    );
  }
  const skillsToRun = graph.stages.map((stage) => stage.skillName);

  return {
    runId: run.id,
    workflowId: run.workflow.id,
    workflowName: run.workflow.name,
    userId: run.workflow.userId,
    orgId: run.workflow.orgId,
    tenantId: run.workflow.orgId ?? run.workflow.userId,
    definition,
    graph,
    hasPersistedGraph,
    runInput,
    skillsToRun,
    initialContext: `Input Variables: ${JSON.stringify(runInput)}`,
    attempt,
  };
}

export interface SkillStepExecutionParams {
  runId: string;
  workflowId: string;
  userId: string;
  orgId?: string | null;
  tenantId?: string;
  workflowName: string;
  skillName: string;
  stepIndex: number;
  currentContext: string;
  cumulativeTokens: number;
  stagePurpose?: string;
  /** Pre-connected MCP client — when provided, this step does NOT open/close the connection */
  mcpClient?: Client;
}

export interface SkillStepExecutionResult {
  output: string;
  tokensUsed: number;
  artifact: WorkflowArtifact;
}

export async function executeWorkflowSkillStep(
  params: SkillStepExecutionParams
): Promise<SkillStepExecutionResult> {
  const { workflowId, userId, workflowName, skillName, currentContext, cumulativeTokens } = params;
  const stageContext = boundWorkflowStageContext(params.stagePurpose
    ? `## Stage objective\n${params.stagePurpose}\n\n## Workflow input and dependencies\n${currentContext}`
    : currentContext);

  let killSwitchStatus;
  try {
    killSwitchStatus = await getDurableKillSwitchStatus({
      capability: [skillName, "workflow.execute"],
      agentId: workflowId,
      tenantId: params.tenantId ?? userId,
    });
  } catch {
    throw new WorkflowExecutionError(
      "Emergency control status could not be verified, so this workflow step was stopped.",
      { workflowId, step: "kill_switch_check_failed" },
    );
  }
  if (killSwitchStatus.blocked) {
    throw new WorkflowExecutionError(
      "Workflow step was stopped by an active administrator emergency control.",
      { workflowId, step: "kill_switch", orderId: killSwitchStatus.matchingOrder?.orderId ?? "" },
    );
  }

  // If caller passes a pre-connected client, reuse the Streamable HTTP client across
  // skill steps. Its fetch wrapper mints a fresh owner-scoped token per request.
  const ownConnection = !params.mcpClient;
  let mcpClient: Client;
  let transport: StreamableHTTPClientTransport | undefined;

  if (params.mcpClient) {
    mcpClient = params.mcpClient;
  } else {
    const built = buildWorkflowMcpClient({
      runId: params.runId,
      workflowId,
      userId,
      orgId: params.orgId ?? null,
      allowedSkillNames: [skillName],
    });
    mcpClient = built.client;
    transport = built.transport;
  }

  try {
    if (ownConnection && transport) {
      await mcpClient.connect(transport);
    }

    let toolResult;
    try {
      toolResult = await mcpClient.callTool({
        name: "activate_skill",
        arguments: { skill_name: skillName },
      });
    } catch (error) {
      throw new WorkflowExecutionError(
        `MCP tool call failed for skill '${skillName}': ${error instanceof Error ? error.message : "unknown transport error"}`,
        { workflowId, step: skillName }
      );
    }

    const toolResponse = toolResult as { content?: unknown; isError?: unknown };
    const contentItems = Array.isArray(toolResponse.content)
      ? toolResponse.content.filter((content): content is { type: string; text?: string } =>
        typeof content === "object" && content !== null &&
        "type" in content && typeof content.type === "string"
      )
      : [];
    const systemContent = contentItems.find((content) => content.type === "text")?.text ?? "";

    if (toolResponse.isError === true) {
      const rejection = typeof systemContent === "string"
        ? systemContent.slice(0, 240)
        : "MCP server marked the tool result as an error.";
      throw new WorkflowExecutionError(
        `MCP rejected skill activation for '${skillName}': ${rejection}`,
        { workflowId, step: skillName }
      );
    }

    if (!systemContent) {
      throw new WorkflowExecutionError(
        `MCP runtime returned empty content for skill '${skillName}'. Verify the skill exists in the registry.`,
        { workflowId, step: skillName }
      );
    }

    // Do not retrieve tenant knowledge or call the model unless skill activation was
    // authorized and returned usable content.
    const [groundingResult] = await Promise.allSettled([
      knowledgeLayer.retrieveAndTag(
        `${workflowName} ${skillName} ${stageContext.slice(0, 300)}`,
        [],
        { maxResults: 6 }
      ),
    ]);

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
    }

    const { output, tokensUsed } = await runLLMWithRetry(groundedSystemContent, stageContext, {
      workflowId,
      userId,
      skillName,
      cumulativeTokens,
    });

    const artifact: WorkflowArtifact = {
      kind: "skill_output",
      content: `### ${skillName}\n\n${output}`,
      createdAt: new Date().toISOString(),
    };

    return { output, tokensUsed, artifact };
  } finally {
    // Only close the connection if this step owns it (i.e. no pre-connected client was passed in)
    if (ownConnection && transport) {
      try { await transport.close(); } catch { }
    }
  }
}

export interface FinalizeWorkflowParams {
  runId: string;
  workflowId: string;
  userId: string;
  definition: {
    outcome?: string;
    delivery?: "slack" | "none";
  };
  artifacts: WorkflowArtifact[];
  currentContext: string;
  cumulativeTokens: number;
  attempt: number;
}

export async function finalizeWorkflowExecution(
  params: FinalizeWorkflowParams
): Promise<ExecutorResult> {
  const { runId, userId, definition, artifacts, currentContext, attempt } = params;

  // Establish a database-ordered point of no return before any external delivery.
  // Pausing first cancels a running job; finalization first means the side effect
  // was already committed to begin and the pause response reports it separately.
  const finalizing = await prisma.workflowRun.updateMany({
    where: {
      id: runId,
      status: "running",
      workflow: { status: "ready" },
    },
    data: { status: "finalizing" },
  });
  if (finalizing.count !== 1) {
    const currentRun = await prisma.workflowRun.findUnique({ where: { id: runId }, select: { status: true } });
    if (currentRun?.status === "cancelled") {
      await prisma.workflowRunAttempt.updateMany({
        where: { runId, attempt, status: "claimed" },
        data: { status: "failed", error: "Workflow was paused before finalization.", finishedAt: new Date() },
      });
      return { status: "skipped", artifacts: [], error: "Workflow was paused before finalization." };
    }
    throw new WorkflowExecutionError("Workflow run is no longer eligible for finalization.", {
      workflowId: params.workflowId,
      step: "finalization_claim",
    });
  }

  const finalOutcome: WorkflowArtifact = {
    kind: "slack_draft",
    content: `**Outcome:** ${definition.outcome ?? "Workflow completed."}\n\n${currentContext.slice(0, 2000)}`,
    createdAt: new Date().toISOString(),
  };
  artifacts.push(finalOutcome);

  if (definition.delivery === "slack") {
    artifacts.push(await postToSlack(userId, finalOutcome.content));
  }

  await prisma.$transaction(async (transaction) => {
    const completed = await transaction.workflowRun.updateMany({
      where: { id: runId, status: "finalizing" },
      data: { status: "succeeded", output: JSON.stringify(artifacts), finishedAt: new Date() },
    });
    if (completed.count !== 1) {
      throw new WorkflowExecutionError("Workflow run left finalizing state before completion was recorded.", {
        workflowId: params.workflowId,
        step: "finalization_commit",
      });
    }
    await transaction.workflowRunAttempt.update({
      where: { runId_attempt: { runId, attempt } },
      data: { status: "succeeded", finishedAt: new Date() },
    });
    await transaction.workflowEvent.create({
      data: { runId, type: "status_changed", message: "Workflow executed via serialized Inngest steps." },
    });
  });

  return { status: "succeeded", artifacts };
}

// ─── Main Executor (Standalone Batch Mode) ─────────────────────────────────────

/**
 * Daily per-user queued-run guard. Prevents a single user from flooding the
 * execution queue and starving other tenants' Inngest concurrency slots.
 */
const checkWorkflowRunQuota = createWorkflowRunQuotaChecker((userId, dayStart) =>
  prisma.workflowRun.count({
    where: {
      initiatedBy: userId,
      createdAt: { gte: dayStart },
    },
  })
);

export const checkUserRunQuota = checkWorkflowRunQuota;

async function recordWorkflowInitializationFailure(runId: string, message: string): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    const runChanged = await transaction.workflowRun.updateMany({
      where: { id: runId, status: "running" },
      data: { status: "failed", error: message, finishedAt: new Date() },
    });
    const attemptsChanged = await transaction.workflowRunAttempt.updateMany({
      where: { runId, status: "claimed" },
      data: { status: "failed", error: message, finishedAt: new Date() },
    });
    if (runChanged.count > 0 || attemptsChanged.count > 0) {
      await transaction.workflowEvent.create({
        data: { runId, type: "status_changed", message: `Workflow initialization failed: ${message}` },
      });
    }
  });
}

export async function executeSingleWorkflowRun(runId: string): Promise<ExecutorResult> {
  let initialized: InitializedWorkflowRun | null = null;
  try {
    initialized = await initializeWorkflowRun(runId);
  } catch (err) {
    if (err instanceof WorkflowExecutionError && err.message.includes("already claimed")) {
      return { status: "failed", artifacts: [], error: err.message };
    }
    const message = err instanceof Error ? err.message : "Initialization failed.";
    await recordWorkflowInitializationFailure(runId, message).catch((persistError) => {
      console.error("[workflow-executor] failed to persist initialization failure", {
        runId,
        errorType: persistError instanceof Error ? persistError.name : "unknown",
      });
    });
    return { status: "failed", artifacts: [], error: message };
  }

  const { workflowId, workflowName, userId, orgId, tenantId, definition, graph, hasPersistedGraph, runInput, skillsToRun, initialContext, attempt } = initialized;
  const artifacts: WorkflowArtifact[] = [];
  let currentContext = initialContext;
  let cumulativeTokens = 0;

  // Open a single Streamable HTTP client and reuse it across all skill steps in this run.
  // The transport fetch wrapper issues a new short-lived owner token for each request.
  let sharedMcpClient: Client | undefined;
  let sharedTransport: StreamableHTTPClientTransport | undefined;
  try {
    const built = buildWorkflowMcpClient({ runId, workflowId, userId, orgId, allowedSkillNames: skillsToRun });
    sharedMcpClient = built.client;
    sharedTransport = built.transport;
    await sharedMcpClient.connect(sharedTransport);
  } catch (connErr) {
    const message = connErr instanceof Error ? connErr.message : "MCP connection failed.";
    console.error(`[SkillOS Labs Inc Executor] MCP connection failed for run=${runId}: ${message}\n`);
    try { await sharedTransport?.close(); } catch { }
    await prisma.$transaction(async (transaction) => {
      const changed = await transaction.workflowRun.updateMany({
        where: { id: runId, status: "running" },
        data: { status: "failed", error: message, finishedAt: new Date() },
      });
      const failedAttempt = await transaction.workflowRunAttempt.updateMany({
        where: { runId, attempt, status: "claimed" },
        data: { status: "failed", error: message, finishedAt: new Date() },
      });
      if (changed.count || failedAttempt.count) {
        await transaction.workflowEvent.create({ data: { runId, type: "status_changed", message: `MCP connection failed: ${message}` } });
      }
    }).catch(() => null);
    return { status: "failed", artifacts: [], error: message };
  }

  try {
    if (hasPersistedGraph) {
      const graphSummary = await executeWorkflowGraph<SkillStepExecutionResult>({
        graph,
        runInput,
        initialContext,
        executeStage: async (stage, stageIndex, stageContext, tokensSoFar) => {
          try {
            const stepResult = await executeWorkflowSkillStep({
              runId,
              workflowId,
              userId,
              orgId,
              tenantId,
              workflowName,
              skillName: stage.skillName,
              stagePurpose: stage.purpose,
              stepIndex: stageIndex + 1,
              currentContext: stageContext,
              cumulativeTokens: tokensSoFar,
              mcpClient: sharedMcpClient,
            });
            return { kind: "executed" as const, value: stepResult };
          } catch (error) {
            if (error instanceof WorkflowExecutionError && error.context?.step === "kill_switch") {
              return { kind: "blocked" as const, orderId: error.context.orderId ?? "unknown" };
            }
            if (error instanceof WorkflowExecutionError && error.context?.step === "kill_switch_check_failed") {
              return { kind: "control_unavailable" as const };
            }
            throw error;
          }
        },
        onStageSkipped: async (stage, reason) => {
          await prisma.workflowEvent.create({
            data: {
              runId,
              type: "stage_skipped",
              message: `Workflow stage ${stage.id} was skipped because its condition or dependencies did not match.`,
              metadata: JSON.stringify({ stageId: stage.id, skillName: stage.skillName, reason }),
            },
          });
        },
      });

      artifacts.push(...graphSummary.stages.flatMap((stageRun) =>
        stageRun.status === "succeeded" && stageRun.value ? [stageRun.value.artifact] : []
      ));
      cumulativeTokens = graphSummary.cumulativeTokens;
      currentContext = graphSummary.finalContext;

      const stoppedGraph = graphSummary.stopped;
      if (stoppedGraph) {
        const controlUnavailable = stoppedGraph.kind === "control_unavailable";
        const reason = stoppedGraph.kind === "control_unavailable"
          ? "Workflow failed closed because emergency-control state could not be verified."
          : `Workflow cancelled by active emergency order ${stoppedGraph.orderId}.`;
        const finalStatus = stoppedGraph.kind === "control_unavailable" ? "failed" : "cancelled";
        await prisma.$transaction(async (transaction) => {
          const changed = await transaction.workflowRun.updateMany({
            where: { id: runId, status: "running" },
            data: { status: finalStatus, error: reason, finishedAt: new Date() },
          });
          const failedAttempt = await transaction.workflowRunAttempt.updateMany({
            where: { runId, attempt, status: "claimed" },
            data: { status: "failed", error: reason, finishedAt: new Date() },
          });
          if (changed.count > 0 || failedAttempt.count > 0) {
            await transaction.workflowEvent.create({
              data: {
                runId,
                type: "status_changed",
                message: controlUnavailable
                  ? "Workflow failed closed because emergency-control state was unavailable."
                  : "Workflow cancelled because an active emergency control blocked a graph stage.",
                metadata: JSON.stringify({
                  stageId: stoppedGraph.stageId,
                  orderId: stoppedGraph.kind === "blocked" ? stoppedGraph.orderId : undefined,
                  controlUnavailable,
                }),
              },
            });
          }
        });
        return { status: finalStatus, artifacts, error: reason };
      }

      if (!graphSummary.stages.some((stageRun) => stageRun.status === "succeeded")) {
        throw new WorkflowExecutionError("No workflow stage matched the run input or completed dependencies.", {
          workflowId,
          step: "graph_no_executable_stages",
        });
      }
    } else {
      // Keep the old memoized sequential behavior for definitions created before graph persistence.
      for (let i = 0; i < skillsToRun.length; i++) {
        const skillName = skillsToRun[i];
        const stepIndex = i + 1;

        const stepResult = await executeWorkflowSkillStep({
          runId,
          workflowId,
          userId,
          orgId,
          tenantId,
          workflowName,
          skillName,
          stepIndex,
          currentContext,
          cumulativeTokens,
          mcpClient: sharedMcpClient,
        });

        artifacts.push(stepResult.artifact);
        currentContext = `Previous step (${skillName}) output:\n${stepResult.output}`;
        cumulativeTokens += stepResult.tokensUsed;
      }
    }

    return await finalizeWorkflowExecution({
      runId,
      workflowId,
      userId,
      definition,
      artifacts,
      currentContext,
      cumulativeTokens,
      attempt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Workflow execution failed.";
    const isConfigError = error instanceof WorkflowExecutionError;

    console.error(
      `[SkillOS Labs Inc Executor] Run failed: run=${runId} error="${message}" config_error=${isConfigError}\n`
    );

    await prisma.$transaction(async (transaction) => {
      const changed = await transaction.workflowRun.updateMany({
        where: { id: runId, status: { in: ["running", "finalizing"] } },
        data: { status: "failed", error: message, finishedAt: new Date() },
      });
      const failedAttempt = await transaction.workflowRunAttempt.updateMany({
        where: { runId, attempt, status: "claimed" },
        data: { status: "failed", error: message, finishedAt: new Date() },
      });
      if (changed.count || failedAttempt.count) {
        await transaction.workflowEvent.create({
          data: { runId, type: "status_changed", message: `Workflow failed: ${message}` },
        });
      }
    });

    return { status: "failed", artifacts: [], error: message };
  } finally {
    try { await sharedTransport?.close(); } catch { }
  }
}

/**
 * Process queued workflow runs concurrently up to a safe concurrency cap.
 * Previously sequential (O(N) LLM latency); now uses Promise.allSettled for
 * true concurrent execution, capped at MAX_CONCURRENT_BATCH to protect the
 * shared MCP server from connection storms.
 */
const MAX_CONCURRENT_BATCH = 5;

export async function processQueuedWorkflowRuns(limit = 10): Promise<ExecutorResult[]> {
  const queued = await prisma.workflowRun.findMany({
    where: { status: "queued" },
    orderBy: { createdAt: "asc" },
    take: Math.min(limit, MAX_CONCURRENT_BATCH),
    select: { id: true },
  });

  if (queued.length === 0) return [];

  // Execute concurrently — each run opens its own shared MCP connection internally
  const settled = await Promise.allSettled(
    queued.map((item) => executeSingleWorkflowRun(item.id))
  );

  return settled.map((result) =>
    result.status === "fulfilled"
      ? result.value
      : { status: "failed" as const, artifacts: [], error: result.reason instanceof Error ? result.reason.message : "Unknown error" }
  );
}
