/**
 * SkillOS Labs Inc Client SDK for TypeScript / Node.js  (v1.1.0)
 *
 * Programmatic client for SkillOS Labs Inc Platform & MCP Runtime.
 *
 * Surface:
 *   - activateSkill()          → Retrieve SDS governance system prompt by skill name
 *   - listSkills()             → Query the live registry by tier, domain, access level, or text
 *   - createWorkflow()         → Persist a new workflow definition
 *   - runWorkflow()            → Enqueue a workflow execution run
 *   - ingestKnowledge()        → Inject a URL or raw text into the grounded knowledge store
 *   - getProjectMemory()       → Query per-user project memory records
 *   - checkEntitlement()       → Check quota and plan access for a given skill
 *   - getDecisionSummary()     → Retrieve alignment calibration stats from the Decision Ledger
 *
 * Design principles:
 *   - Zero simulated data (RULE 8) — all values are live DB reads.
 *   - Rule 7 error contract: all thrown errors include `.code` in SCREAMING_SNAKE_CASE.
 *   - 3AM-safe: every error message names the failing operation and its root cause.
 *   - Successor-safe: every method has a JSDoc comment explaining what, why, and failure modes.
 */
import { prisma } from "./prisma";
import { inngest } from "./inngest/client";
import { checkEntitlement as dbCheckEntitlement, type Plan } from "./entitlements";
import { DEMO_DECISION_IDEMPOTENCY_PREFIX } from "./decision-accountability";
import { resolvePlatformSkillActivation } from "./platform-skill-activation";
import { isWorkflowExecutionEnabled } from "./workflow-execution";
import { dispatchWorkflowQueueEvent, type WorkflowQueueDispatchResult } from "./workflow-queue";
import { createWorkflowRunWithinQuota, WorkflowRunQuotaUnavailableError } from "./workflow-run-quota";
import { getMemoryReadWhere } from "./memory-access";
import { createWorkflowRunRevisionMetadata } from "./workflow-approval";
import { checkWorkflowSkillActivation, readWorkflowSkillNames } from "./workflow-skill-activation";

// ─── Error Type ───────────────────────────────────────────────────────────────

export class SkillOSError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = "SkillOSError";
  }
}

// ─── Options & Response Types ─────────────────────────────────────────────────

export interface SkillOSClientOptions {
  /** Metadata label returned in SDK responses; does not route requests to a region. */
  region ?: "us-east-1" | "eu-west-1" | "ap-southeast-1" | "me-central-1" | "sa-east-1" | "africa-nairobi" | "global";
}

export interface ActivateSkillOptions {
  skillName: string;
}

export interface SkillActivationResponse {
  skillName: string;
  version: string;
  systemPrompt: string;
  /** True means the registry artifact loaded; it is not an entitlement decision. */
  allowed: boolean;
  region: string;
}

export interface ListSkillsOptions {
  tier?: number;
  domain?: string;
  accessLevel?: "ordinary" | "premium" | "enterprise_only";
  search?: string;
  limit?: number;
}

export interface SkillSummary {
  skillName: string;
  displayName: string;
  version: string;
  tier: number;
  domain: string;
  accessLevel: string;
  description?: string;
}

export interface CreateWorkflowOptions {
  name: string;
  description?: string;
  triggerType?: "manual" | "github_issue" | "pull_request" | "research_request";
  /** One or more skill names to chain in sequence */
  skills: string[];
  outcome: string;
  delivery?: "slack" | "none";
  requiresApproval?: boolean;
  userId: string;
}

export interface WorkflowResponse {
  workflowId: string;
  name: string;
  status: string;
}

export interface RunWorkflowOptions {
  workflowId: string;
  /** JSON-serializable input to pass to the first skill step */
  input?: Record<string, unknown>;
  userId: string;
}

export interface WorkflowRunResponse {
  runId: string;
  workflowId: string;
  status: string;
  queuedAt: string;
  dispatchState?: WorkflowQueueDispatchResult["state"];
}

export interface IngestKnowledgeOptions {
  /** A URL to scrape (if provided, `text` is ignored) */
  url?: string;
  /** Raw text to persist directly (used when URL is not available) */
  text?: string;
  title: string;
  sourceId?: string;
  authorityScore?: number;
  /** How long in days before this document expires from the grounding store */
  ttlDays?: number;
  metadata?: Record<string, unknown>;
}

export interface KnowledgeIngestResponse {
  status: "queued" | "persisted";
  documentId?: string;
}

export interface CheckEntitlementOptions {
  userId: string;
  plan: Plan;
  orgId?: string;
  skillAccessLevel: "ordinary" | "premium" | "enterprise_only";
  skillName?: string;
}

export interface EntitlementSummary {
  allowed: boolean;
  reason?: string;
  remaining?: number;
  dailyQuota?: number;
  resetAt?: Date;
}

export interface DecisionSummaryResponse {
  total: number;
  aligned: number;
  alignmentRate: number | null;
  overrideCount: number;
  inconclusiveCount: number;
}

// ─── SkillOSClient ────────────────────────────────────────────────────────────

export class SkillOSClient {
  private region: string;

  constructor(options: SkillOSClientOptions = {}) {
    this.region = options.region ?? "global";
  }

  // ─── 1. Activate Skill ─────────────────────────────────────────────────────

  /**
   * Retrieve the SDS governance system prompt for a named skill.
   *
   * The returned `systemPrompt` is the full Component 2–13 markdown body, suitable
   * for injection as the LLM system message before any user turn.
   * This internal database-backed method does not authenticate callers or check
   * subscription entitlements; its caller must enforce both before exposing it.
   *
   * Failure modes:
   *   - Skill is unpublished or absent from the verified source registry → SKILL_NOT_FOUND
   *   - Publication metadata or skill artifact cannot be verified → SKILL_PUBLICATION_UNVERIFIED
   */
  async activateSkill(options: ActivateSkillOptions): Promise < SkillActivationResponse > {
    const resolution = await resolvePlatformSkillActivation(options.skillName);
    if (!resolution.allowed) {
      if (resolution.reason === "invalid_skill_name" || resolution.reason === "not_publishable" || resolution.reason === "skill_not_found") {
        throw new SkillOSError(`Skill '${options.skillName}' not found in the published registry.`, "SKILL_NOT_FOUND");
      }
      throw new SkillOSError("Skill publication status or artifact integrity could not be verified.", "SKILL_PUBLICATION_UNVERIFIED");
    }
    const skill = resolution.artifact.skill;

    // Track activation
    await prisma.skillActivation.create({
      data: { skillName: skill.skillName, source: "sdk" },
    });

    if(!skill.content.trim()) {
    throw new SkillOSError(
      `Skill '${options.skillName}' exists in the registry but its artifact has no loadable content.`,
      "SKILL_CONTENT_MISSING"
    );
  }

  return {
    skillName: skill.skillName,
    version: skill.version,
    systemPrompt: skill.content,
    allowed: true,
    region: this.region,
  };
}

  // ─── 2. List Skills ────────────────────────────────────────────────────────

  /**
   * Query the live registry for skills matching the given filters.
   *
   * Results are ordered by tier ASC, then displayName ASC.
   * Defaults to returning up to 100 skills if no limit is set.
   *
   * Failure modes:
   *   - Database unavailable → REGISTRY_UNAVAILABLE
   */
  async listSkills(options: ListSkillsOptions = {}): Promise < SkillSummary[] > {
  const { tier, domain, accessLevel, search, limit = 100 } = options;

  try {
    const skills = await prisma.skill.findMany({
      where: {
        ...(tier !== undefined ? { tier } : {}),
        ...(domain ? { domain: { contains: domain, mode: "insensitive" } } : {}),
        ...(accessLevel ? { accessLevel } : {}),
        ...(search
          ? {
            OR: [
              { displayName: { contains: search, mode: "insensitive" } },
              { domain: { contains: search, mode: "insensitive" } },
            ],
          }
          : {}),
      },
      orderBy: [{ tier: "asc" }, { displayName: "asc" }],
      take: limit,
      select: {
        skillName: true,
        displayName: true,
        version: true,
        tier: true,
        domain: true,
        accessLevel: true,
      },
    });

    return skills as SkillSummary[];
  } catch(error) {
    throw new SkillOSError(
      `Failed to list skills from registry: ${error instanceof Error ? error.message : "unknown database error"}.`,
      "REGISTRY_UNAVAILABLE"
    );
  }
}

  // ─── 3. Create Workflow ────────────────────────────────────────────────────

  /**
   * Persist a new workflow definition with one or more skill steps.
   *
   * Multi-skill workflows are serialized by the Inngest runner in BQ-04 —
   * each skill executes in a separate durable step with memoization.
   *
   * Failure modes:
   *   - Validation failure (name too short, zero skills) → VALIDATION_ERROR
   *   - Database unavailable → WORKFLOW_PERSIST_FAILED
   */
  async createWorkflow(options: CreateWorkflowOptions): Promise < WorkflowResponse > {
  if(!options.name || options.name.trim().length < 3) {
  throw new SkillOSError(
    "Workflow name must be at least 3 characters.",
    "VALIDATION_ERROR"
  );
}
if (!Array.isArray(options.skills) || options.skills.length === 0 || options.skills.some((skill) => typeof skill !== "string" || skill.trim().length === 0)) {
  throw new SkillOSError(
    "At least one skill name is required in the workflow definition.",
    "VALIDATION_ERROR"
  );
}

const skillActivation = await checkWorkflowSkillActivation(options.skills);
if (!skillActivation.allowed) {
  throw new SkillOSError(skillActivation.message, skillActivation.code);
}

try {
  const workflow = await prisma.workflow.create({
    data: {
      userId: options.userId,
      name: options.name.trim(),
      description: options.description?.trim(),
      status: "draft",
      triggerType: options.triggerType ?? "manual",
      requiresApproval: options.requiresApproval ?? true,
      definition: JSON.stringify({
        trigger: options.triggerType ?? "manual",
        skills: options.skills,
        outcome: options.outcome,
        delivery: options.delivery ?? "none",
      }),
    },
  });

  return {
    workflowId: workflow.id,
    name: workflow.name,
    status: workflow.status,
  };
} catch (error) {
  throw new SkillOSError(
    `Failed to persist workflow: ${error instanceof Error ? error.message : "unknown error"}.`,
    "WORKFLOW_PERSIST_FAILED"
  );
}
  }

  // ─── 4. Run Workflow ───────────────────────────────────────────────────────

  /**
   * Enqueue a workflow execution run.
   *
   * Creates a WorkflowRun record in "queued" or "awaiting_approval" state,
   * then fires the Inngest `workflow/run.queued` event for approved runs. Runs
   * owned by another user are not visible, and approval-gated workflows remain
   * awaiting approval until an owner explicitly approves the run.
   * Returns the persisted status — callers should poll via the REST API.
   *
   * Failure modes:
   *   - Workflow not found → WORKFLOW_NOT_FOUND
   *   - Execution disabled → EXECUTION_DISABLED
   *   - Workflow is archived → WORKFLOW_ARCHIVED
   *   - Quota exceeded → RUN_QUOTA_EXCEEDED
   *   - Queue dispatch failure → returned run status is failed or dispatch_unconfirmed
   */
  async runWorkflow(options: RunWorkflowOptions): Promise < WorkflowRunResponse > {
    if (!isWorkflowExecutionEnabled()) {
      throw new SkillOSError("Workflow execution is not enabled in this environment.", "EXECUTION_DISABLED");
    }

    const workflow = await prisma.workflow.findFirst({
      where: { id: options.workflowId, userId: options.userId },
      select: { id: true, userId: true, orgId: true, status: true, requiresApproval: true, definition: true, triggerType: true, githubRepository: true },
    });

    if (!workflow) {
      throw new SkillOSError(`Workflow '${options.workflowId}' not found.`, "WORKFLOW_NOT_FOUND");
    }
    if (workflow.status === "archived") {
      throw new SkillOSError("Archived workflows cannot be run.", "WORKFLOW_ARCHIVED");
    }
    if (workflow.status !== "draft" && workflow.status !== "ready") {
      throw new SkillOSError("This workflow is not in a runnable state.", "WORKFLOW_NOT_READY");
    }

    const skillNames = readWorkflowSkillNames(workflow.definition);
    if (!skillNames) {
      throw new SkillOSError("Workflow definition has no valid skill sequence and cannot be run.", "INVALID_WORKFLOW_DEFINITION");
    }
    const skillActivation = await checkWorkflowSkillActivation(skillNames);
    if (!skillActivation.allowed) {
      throw new SkillOSError(skillActivation.message, skillActivation.code);
    }

    let quotaBoundRun: Awaited<ReturnType<typeof createWorkflowRunWithinQuota>>;
    try {
      quotaBoundRun = await createWorkflowRunWithinQuota({
        userId: options.userId,
        createData: {
          workflowId: workflow.id,
          initiatedBy: options.userId,
          status: workflow.requiresApproval ? "awaiting_approval" : "queued",
          input: options.input ? JSON.stringify(options.input) : "{}",
          events: {
            create: {
              type: workflow.requiresApproval ? "approval_requested" : "queued",
              message: workflow.requiresApproval
                ? "Approval is required before this run can execute."
                : "Run queued for a future executor.",
              metadata: createWorkflowRunRevisionMetadata(workflow.definition, workflow),
            },
          },
        },
        prepareRun: workflow.status === "draft"
          ? async (transaction) => {
            const promoted = await transaction.workflow.updateMany({
              where: { id: workflow.id, userId: options.userId, status: "draft" },
              data: { status: "ready" },
            });
            if (promoted.count !== 1) {
              throw new SkillOSError("Workflow state changed before the run was created. Refresh and try again.", "WORKFLOW_STATE_CHANGED");
            }
          }
          : undefined,
      });
    } catch (error) {
      if (error instanceof WorkflowRunQuotaUnavailableError) {
        throw new SkillOSError("Could not verify the daily workflow run limit. No run was created.", "RUN_QUOTA_UNAVAILABLE");
      }
      throw error;
    }
    if (!quotaBoundRun.allowed) {
      throw new SkillOSError(quotaBoundRun.reason, "RUN_QUOTA_EXCEEDED");
    }

    const run = quotaBoundRun.run;
    const status = run.status;

    if (status === "awaiting_approval") {
      return {
        runId: run.id,
        workflowId: workflow.id,
        status,
        queuedAt: run.createdAt.toISOString(),
      };
    }

    const dispatch = await dispatchWorkflowQueueEvent(run.id);
    if (dispatch.state === "dispatched") {
      return { runId: run.id, workflowId: workflow.id, status: "queued", queuedAt: run.createdAt.toISOString() };
    }

    console.error("[SkillOSClient] workflow queue dispatch did not complete", {
      runId: run.id,
      state: dispatch.state,
      errorType: dispatch.errorType,
      runStatus: dispatch.state === "already_claimed" ? dispatch.runStatus : undefined,
    });

    return {
      runId: run.id,
      workflowId: workflow.id,
      status: dispatch.state === "failed"
        ? "failed"
        : dispatch.state === "already_claimed"
          ? dispatch.runStatus ?? "dispatch_unconfirmed"
          : "dispatch_unconfirmed",
      queuedAt: run.createdAt.toISOString(),
      dispatchState: dispatch.state,
    };
  }

  // ─── 5. Ingest Knowledge ───────────────────────────────────────────────────

  /**
   * Inject a document into the grounded knowledge store.
   *
   * If `url` is provided, Inngest will scrape the page via the Tavily Extract API
   * asynchronously and return `status: "queued"`.
   * If only `text` is provided, the record is persisted synchronously.
   *
   * Failure modes:
   *   - Neither url nor text provided → VALIDATION_ERROR
   *   - Database unavailable → KNOWLEDGE_PERSIST_FAILED
   */
  async ingestKnowledge(options: IngestKnowledgeOptions): Promise < KnowledgeIngestResponse > {
  if(!options.url && !options.text) {
  throw new SkillOSError(
    "Either url or text must be provided for knowledge ingestion.",
    "VALIDATION_ERROR"
  );
}

// URL-based ingestion: fire Inngest async scrape event
if (options.url) {
  await inngest.send({
    name: "knowledge/document.ingested",
    data: {
      url: options.url,
      title: options.title,
      sourceId: options.sourceId,
      authorityScore: options.authorityScore,
      ttlDays: options.ttlDays,
      metadata: options.metadata,
    },
  });
  return { status: "queued" };
}

// Text-based ingestion: synchronous persist (url=null is allowed by schema)
try {
  const expiresAt = options.ttlDays
    ? new Date(Date.now() + options.ttlDays * 86_400_000)
    : null;

  const doc = await prisma.knowledgeDocument.create({
    data: {
      sourceId: options.sourceId ?? "sdk-ingest",
      sourceType: "sdk",
      title: options.title,
      content: (options.text ?? "").slice(0, 10_000),
      // url: null — text-only docs have no canonical URL
      authorityScore: options.authorityScore ?? 65,
      retrievedAt: new Date(),
      ...(expiresAt ? { expiresAt } : {}),
      metadata: options.metadata ? JSON.stringify(options.metadata) : "{}",
    },
  });
  return { status: "persisted", documentId: doc.id };
} catch (error) {
  throw new SkillOSError(
    `Failed to persist knowledge document: ${error instanceof Error ? error.message : "unknown error"}.`,
    "KNOWLEDGE_PERSIST_FAILED"
  );
}
  }

  // ─── 6. Get Project Memory ─────────────────────────────────────────────────

  /**
   * Query per-user project memory records by category, tag, and/or full-text search.
   *
   * Returns records owned by the user AND globally seeded (isSeeded: true) records.
   * Ordered by timestamp DESC (most recent first).
   *
   * Empty query results return an empty array. Database errors propagate from Prisma.
   */
  async getProjectMemory(
  userId: string,
  query ?: {
    category?: string;
    search?: string;
    tag?: string;
    tags?: string[];
  }
) {
  const andConditions: object[] = [];

  if (query?.category) {
    andConditions.push({ category: query.category });
  }

  if (query?.tag) {
    andConditions.push({ tags: { has: query.tag } });
  } else if (query?.tags && query.tags.length > 0) {
    andConditions.push({ tags: { hasSome: query.tags } });
  }

  if (query?.search && query.search.trim()) {
    const s = query.search.trim();
    andConditions.push({
      OR: [
        { title: { contains: s, mode: "insensitive" } },
        { content: { contains: s, mode: "insensitive" } },
        { tags: { has: s } },
      ],
    });
  }

  const records = await prisma.memoryRecord.findMany({
    where: {
      ...getMemoryReadWhere(userId),
      ...(andConditions.length > 0 ? { AND: andConditions } : {}),
    },
    orderBy: { timestamp: "desc" },
  });

  return records.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category,
    content: r.content,
    tags: r.tags,
    isSeeded: r.isSeeded,
    authorSkill: r.authorSkill ?? undefined,
    timestamp: r.timestamp.toISOString(),
    region: this.region,
  }));
}

  // ─── 7. Check Entitlement ──────────────────────────────────────────────────

  /**
   * Check whether a user is entitled to activate a skill at a given access level.
   *
   * Respects plan-level access matrix, daily rate limits, and org-pooled quotas for
   * team plans. Safe to call before any LLM invocation to prevent quota overruns.
   *
   * Failure modes:
   *   - Database unavailable → returns `allowed: false` with code ENTITLEMENT_CHECK_FAILED.
   */
  async checkEntitlement(options: CheckEntitlementOptions): Promise < EntitlementSummary > {
  try {
    const result = await dbCheckEntitlement({
      userId: options.userId,
      plan: options.plan,
      orgId: options.orgId ?? null,
      skillAccessLevel: options.skillAccessLevel,
      skillName: options.skillName,
    });

    return {
      allowed: result.allowed,
      reason: result.reason,
      remaining: result.remaining,
      dailyQuota: result.dailyQuota,
      resetAt: result.resetAt,
    };
  } catch(error) {
    throw new SkillOSError(
      `Entitlement check failed: ${error instanceof Error ? error.message : "unknown error"}.`,
      "ENTITLEMENT_CHECK_FAILED"
    );
  }
}

  // ─── 8. Get Decision Summary ───────────────────────────────────────────────

  /**
   * Retrieve an alignment calibration summary from the Decision Accountability Ledger.
   *
   * The alignment rate is calculated across all DecisionRecord rows that have a recorded
   * human decision (where `alignedWithAi` is non-null).
   *
   * Returns null for `alignmentRate` when fewer than 10 records exist
   * (insufficient evidence per the DECISION-ACCOUNTABILITY spec).
   *
   * Failure modes:
   *   - Database unavailable → DECISION_LEDGER_UNAVAILABLE
   */
  async getDecisionSummary(): Promise < DecisionSummaryResponse > {
  try {
    const [total, alignedCount, overrideCount, inconclusiveCount] = await Promise.all([
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } } }),
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, alignedWithAi: true } }),
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, alignedWithAi: false } }),
      // Inconclusive = decision was logged but no outcome has been recorded yet
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, outcomeAiWasCorrect: null } }),
    ]);

    // Require minimum 10 evaluated decisions before publishing a rate
    const evaluated = alignedCount + overrideCount;
    const alignmentRate = evaluated >= 10
      ? Math.round((alignedCount / evaluated) * 1000) / 10  // e.g. 87.5
      : null;

    return {
      total,
      aligned: alignedCount,
      alignmentRate,
      overrideCount,
      inconclusiveCount,
    };
  } catch(error) {
    throw new SkillOSError(
      `Failed to read Decision Accountability Ledger: ${error instanceof Error ? error.message : "unknown error"}.`,
      "DECISION_LEDGER_UNAVAILABLE"
    );
  }
}
}
