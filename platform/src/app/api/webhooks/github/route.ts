import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { matchesGitHubSignature } from "@/lib/workflow-signature";
import { parseCommitMessage, type ChangeType, type ChangelogVisibility } from "@/lib/changelog-auto";
import { createWorkflowRunRevisionMetadata } from "@/lib/workflow-approval";
import { createWorkflowRunWithinQuota, WorkflowRunQuotaUnavailableError } from "@/lib/workflow-run-quota";
import { verifyGitHubRepositoryAccess } from "@/lib/github-repository-access";
import { normalizeGitHubRepositoryFullName, parseGitHubWorkflowEvent } from "@/lib/github-workflow-event";
import { dispatchWorkflowQueueEvent } from "@/lib/workflow-queue";
import { checkWorkflowSkillActivation, readWorkflowSkillNames } from "@/lib/workflow-skill-activation";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function verifyAuthorization(rawBody: string, request: NextRequest): boolean {
  // 1. Signature-based auth (Standard GitHub Webhook)
  const signature = request.headers.get("x-hub-signature-256");
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (signature && secret && matchesGitHubSignature(rawBody, secret, signature)) {
    return true;
  }

  // 2. Bearer token auth (GitHub Actions or internal dispatch)
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const validTokens = [process.env.ADMIN_API_KEY, process.env.CRON_SECRET, process.env.GITHUB_WEBHOOK_SECRET].filter(Boolean);
    if (validTokens.includes(token)) {
      return true;
    }
  }

  return false;
}

export async function POST(request: NextRequest) {
  const raw = await request.text();

  if (!verifyAuthorization(raw, request)) {
    return errorResponse(401, "Invalid GitHub webhook signature or authorization token.", "UNAUTHORIZED");
  }

  const deliveryHeader = request.headers.get("x-github-delivery")?.trim();
  const isInternalBearerRequest = Boolean(request.headers.get("authorization")) && !request.headers.get("x-hub-signature-256");
  const deliveryId = deliveryHeader || (isInternalBearerRequest
    ? `internal_${createHash("sha256").update(raw).digest("hex")}`
    : null);
  const eventTypeHeader = request.headers.get("x-github-event")?.trim();
  const eventType = eventTypeHeader || (isInternalBearerRequest ? "push" : null);
  if (!deliveryId) return errorResponse(400, "GitHub delivery ID is required for idempotent processing.", "DELIVERY_ID_REQUIRED");
  if (!eventType) return errorResponse(400, "GitHub event type header is required.", "EVENT_TYPE_REQUIRED");

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(raw);
  } catch {
    return errorResponse(400, "Request body must be valid JSON.", "INVALID_JSON");
  }

  // ── 1. Push Event: Changelog Auto-Ingestion ─────────────────────────────────
  if (eventType === "push") {
    const commits = Array.isArray(payload.commits) ? payload.commits : [];
    const ref = typeof payload.ref === "string" ? payload.ref : "";
    
    // Only ingest commits on main/master or tags
    const isMainBranch = ref === "refs/heads/main" || ref === "refs/heads/master" || ref.startsWith("refs/tags/");
    if (!isMainBranch && commits.length > 0) {
      return NextResponse.json({
        accepted: true,
        event: "push",
        message: `Ignored push to non-primary branch: ${ref}`,
        changelogEntriesCreated: 0,
      }, { status: 200 });
    }

    let createdCount = 0;
    let skippedCount = 0;

    for (const commit of commits) {
      const hash = commit.id || commit.sha;
      const fullMessage = (commit.message || "").trim();
      if (!hash || !fullMessage) continue;

      const [rawSubject, ...bodyLines] = fullMessage.split("\n");
      const rawBody = bodyLines.join("\n").trim();
      const date = commit.timestamp ? new Date(commit.timestamp) : new Date();

      const parsed = parseCommitMessage(hash, rawSubject, rawBody, date);
      if (!parsed) {
        skippedCount += 1;
        continue;
      }

      try {
        const existing = await prisma.changelogEntry.findFirst({
          where: { commitHash: parsed.hash },
          select: { id: true },
        });

        if (existing) {
          skippedCount += 1;
          continue;
        }

        let effectiveVersion = "1.4.0";
        try {
          const pkg = require("../../../../../package.json");
          if (typeof pkg?.version === "string") effectiveVersion = pkg.version;
        } catch {}

        await prisma.changelogEntry.create({
          data: {
            version: effectiveVersion,
            releaseDate: parsed.date,
            type: parsed.type,
            title: parsed.title,
            description: parsed.description,
            affectedSections: parsed.affectedSections,
            repairRef: parsed.repairRef,
            buildRef: parsed.buildRef,
            isBreaking: parsed.isBreaking,
            commitHash: parsed.hash,
            visibility: parsed.visibility,
            source: "AUTO_SYNC",
          },
        });
        createdCount += 1;
      } catch (dbErr) {
        if (isUniqueConstraintError(dbErr)) {
          skippedCount += 1;
          continue;
        }
        console.error(`[webhook/github/push] Failed to record changelog commit ${hash}:`, dbErr);
        return errorResponse(503, "Changelog persistence failed. GitHub may retry this delivery.", "CHANGELOG_PERSISTENCE_UNAVAILABLE");
      }
    }

    if (createdCount > 0) {
      try {
        revalidatePath("/changelog");
        revalidatePath("/admin/changelog");
      } catch {}
    }

    return NextResponse.json({
      accepted: true,
      event: "push",
      deliveryId,
      changelogEntriesCreated: createdCount,
      skipped: skippedCount,
      totalCommits: commits.length,
    }, { status: 200 });
  }

  // ── 2. Owner-scoped issue / pull-request workflow trigger ───────────────────
  const githubEvent = parseGitHubWorkflowEvent(eventType, payload);
  if (!githubEvent) {
    return NextResponse.json({ accepted: true, event: eventType, ignored: true, workflowsQueued: 0 }, { status: 202 });
  }
  if (!isWorkflowExecutionEnabled()) {
    return errorResponse(503, "Workflow execution is not enabled in this environment", "EXECUTION_DISABLED");
  }

  const workflows = await prisma.workflow.findMany({
    where: {
      status: "ready",
      triggerType: githubEvent.eventType === "issues" ? "github_issue" : "pull_request",
      githubRepository: githubEvent.repository,
    },
    select: { id: true, userId: true, orgId: true, definition: true, requiresApproval: true, triggerType: true, githubRepository: true },
  });

  const payloadHash = createHash("sha256").update(raw).digest("hex");
  const owners = [...new Set(workflows.map((workflow) => workflow.userId))];
  const authorizedOwners = new Set<string>();
  for (const userId of owners) {
    const access = await verifyGitHubRepositoryAccess(userId, githubEvent.repository);
    if (access.state === "provider_unavailable") {
      return errorResponse(503, "GitHub repository authorization could not be verified. Retry after GitHub or connector storage recovers.", "GITHUB_VERIFICATION_UNAVAILABLE");
    }
    if (access.state === "authorized") authorizedOwners.add(userId);
  }

  let created = 0;
  let directRunsQueued = 0;
  let quotaSkipped = 0;
  let duplicates = 0;
  let dispatchFailures = 0;
  let skillActivationBlocked = 0;
  for (const workflow of workflows) {
    if (!authorizedOwners.has(workflow.userId)) continue;
    const skillNames = readWorkflowSkillNames(workflow.definition);
    if (!skillNames) {
      skillActivationBlocked += 1;
      console.warn("[webhook/github] skipped workflow with invalid skill definition", { workflowId: workflow.id, check: "workflow-skill-definition" });
      continue;
    }
    const skillActivation = await checkWorkflowSkillActivation(skillNames);
    if (!skillActivation.allowed) {
      if (skillActivation.status >= 500) {
        return errorResponse(503, "Skill publication status could not be verified. GitHub may retry this delivery.", skillActivation.code);
      }
      skillActivationBlocked += 1;
      console.warn("[webhook/github] skipped workflow with unpublished skill", {
        workflowId: workflow.id,
        skillName: skillActivation.skillName,
        reason: skillActivation.reason,
      });
      continue;
    }
    try {
      const status = workflow.requiresApproval ? "awaiting_approval" : "queued";
      const quotaBoundRun = await createWorkflowRunWithinQuota({
        userId: workflow.userId,
        createData: {
            workflowId: workflow.id,
            initiatedBy: workflow.userId,
            status,
            input: JSON.stringify(githubEvent.input),
            events: {
              create: {
                type: status === "awaiting_approval" ? "approval_requested" : "queued",
                message: status === "awaiting_approval"
                  ? "Opened GitHub event received for the bound repository. Review and approve before execution."
                  : "Opened GitHub event received for the bound repository and queued for execution.",
                metadata: createWorkflowRunRevisionMetadata(workflow.definition, workflow),
              },
            },
        },
        prepareRun: async (transaction) => {
          await transaction.workflowInboundEvent.create({
            data: {
              workflowId: workflow.id,
              deliveryId: `${deliveryId}:${workflow.id}`,
              eventType: githubEvent.eventType,
              payloadHash,
            },
          });
        },
      });
      if (!quotaBoundRun.allowed) {
        try {
          await prisma.workflowInboundEvent.create({
            data: {
              workflowId: workflow.id,
              deliveryId: `${deliveryId}:${workflow.id}`,
              eventType: `${githubEvent.eventType}:quota_exceeded`,
              payloadHash,
            },
          });
          quotaSkipped += 1;
        } catch (error) {
          if (isUniqueConstraintError(error)) duplicates += 1;
          else throw error;
        }
        continue;
      }
      created += 1;
      if (status === "queued") {
        directRunsQueued += 1;
        const dispatch = await dispatchWorkflowQueueEvent(quotaBoundRun.run.id);
        if (dispatch.state !== "dispatched") {
          dispatchFailures += 1;
          console.error("[webhook/github] workflow queue dispatch did not complete", {
            workflowId: workflow.id,
            runId: quotaBoundRun.run.id,
            state: dispatch.state,
            errorType: dispatch.errorType,
          });
        }
      }
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        duplicates += 1;
        continue;
      }
      if (error instanceof WorkflowRunQuotaUnavailableError) {
        return errorResponse(503, "Could not verify the owner's workflow run limit. GitHub may retry this delivery.", "RUN_QUOTA_UNAVAILABLE");
      }
      console.error("[webhook/github] unable to persist owner-scoped workflow run", {
        workflowId: workflow.id,
        errorType: error instanceof Error ? error.name : "unknown",
      });
      return errorResponse(503, "Workflow event could not be recorded. GitHub may retry this delivery.", "WORKFLOW_EVENT_STORAGE_UNAVAILABLE");
    }
  }

  return NextResponse.json({
    accepted: true,
    event: githubEvent.eventType,
    repository: normalizeGitHubRepositoryFullName(githubEvent.repository),
    workflowsMatched: workflows.length,
    workflowsQueued: directRunsQueued,
    runsAwaitingApproval: created - directRunsQueued,
    skillActivationBlocked,
    quotaSkipped,
    duplicateDeliveries: duplicates,
    queueDispatchFailures: dispatchFailures,
  }, { status: 202 });
}
