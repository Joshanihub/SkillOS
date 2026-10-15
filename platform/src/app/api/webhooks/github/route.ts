import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { matchesGitHubSignature } from "@/lib/workflow-signature";
import { parseCommitMessage, type ChangeType, type ChangelogVisibility } from "@/lib/changelog-auto";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

function verifyAuthorization(rawBody: string, request: NextRequest): boolean {
  // 1. Signature-based auth (Standard GitHub Webhook)
  const signature = request.headers.get("x-hub-signature-256");
  const secret = process.env.GITHUB_WEBHOOK_SECRET || process.env.CRON_SECRET || process.env.ADMIN_API_KEY;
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

  const deliveryId = request.headers.get("x-github-delivery") || `delivery_${Date.now()}`;
  const eventType = request.headers.get("x-github-event") || "push";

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
        console.error(`[webhook/github/push] Failed to record changelog commit ${hash}:`, dbErr);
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

  // ── 2. Issue / Pull Request Event: Workflow Trigger ──────────────────────────
  if (!isWorkflowExecutionEnabled()) {
    return errorResponse(503, "Workflow execution is not enabled in this environment", "EXECUTION_DISABLED");
  }

  const workflows = await prisma.workflow.findMany({
    where: {
      status: "ready",
      triggerType: eventType === "issues" ? "github_issue" : "pull_request",
    },
  });

  const payloadHash = createHash("sha256").update(raw).digest("hex");
  let created = 0;
  for (const workflow of workflows) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.workflowInboundEvent.create({
          data: {
            workflowId: workflow.id,
            deliveryId: `${deliveryId}:${workflow.id}`,
            eventType,
            payloadHash,
          },
        });
        await tx.workflowRun.create({
          data: {
            workflowId: workflow.id,
            status: "awaiting_approval",
            input: raw,
            events: {
              create: {
                type: "approval_requested",
                message: "GitHub event received. Review and approve before delivery.",
              },
            },
          },
        });
      });
      created += 1;
    } catch {
      // Unique delivery IDs make webhook replay idempotent.
    }
  }

  return NextResponse.json({ accepted: true, event: eventType, workflowsQueued: created }, { status: 202 });
}
