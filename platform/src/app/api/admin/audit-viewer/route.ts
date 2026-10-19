/**
 * GET /api/admin/audit-viewer
 *
 * Enterprise audit viewer — admin-only endpoint returning paginated evidence
 * receipts with full decision chain linkage.
 *
 * Phase C — Evidence Gateway beta:
 * "Add a verifiable receipt export and enterprise audit viewer."
 *
 * Access: admin session only (role === "admin" enforced by isConfiguredAdmin).
 *
 * Query parameters:
 *   passportJti   — filter to a specific passport
 *   capability    — filter by capability (e.g. "repository.write")
 *   outcome       — COMPLETED | FAILED | NOT_EXECUTED | INCONCLUSIVE
 *   from          — ISO 8601 start date
 *   to            — ISO 8601 end date
 *   page          — 1-indexed page number (default 1)
 *   pageSize      — results per page (default 25, max 100)
 */

import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isConfiguredAdmin } from "@/lib/admin-access";

export const dynamic = "force-dynamic";

const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 25;

export async function GET(req: NextRequest): Promise<NextResponse> {
  // ── Auth gate: admin only ─────────────────────────────────────────────────
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Double-check against the admin allowlist (defence-in-depth beyond role check)
  const adminCheck = isConfiguredAdmin({
    email: session.user.email ?? undefined,
    githubHandle: (session.user as Record<string, unknown>).githubHandle as string | undefined,
  });

  const role = (session.user as Record<string, unknown>).role;
  if (role !== "platform_owner" && (role !== "admin" || !adminCheck)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // ── Parse query params ────────────────────────────────────────────────────
  const url = new URL(req.url);
  const passportJti = url.searchParams.get("passportJti") ?? undefined;
  const capability = url.searchParams.get("capability") ?? undefined;
  const outcome = url.searchParams.get("outcome") ?? undefined;
  const fromStr = url.searchParams.get("from") ?? undefined;
  const toStr = url.searchParams.get("to") ?? undefined;
  const pageStr = url.searchParams.get("page") ?? "1";
  const pageSizeStr = url.searchParams.get("pageSize") ?? String(DEFAULT_PAGE_SIZE);

  const page = Math.max(1, parseInt(pageStr, 10) || 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(pageSizeStr, 10) || DEFAULT_PAGE_SIZE));
  const skip = (page - 1) * pageSize;

  const from = fromStr ? new Date(fromStr) : undefined;
  const to = toStr ? new Date(toStr) : undefined;

  // Validate dates
  if (from && isNaN(from.getTime())) {
    return NextResponse.json({ error: "Invalid 'from' date" }, { status: 400 });
  }
  if (to && isNaN(to.getTime())) {
    return NextResponse.json({ error: "Invalid 'to' date" }, { status: 400 });
  }

  // ── Build Prisma where clause ─────────────────────────────────────────────
  const where: Prisma.EvidenceReceiptWhereInput = {};

  if (passportJti) {
    where.passport = { jti: passportJti };
  }
  if (capability) {
    where.capability = { contains: capability };
  }
  if (outcome) {
    where.outcome = outcome as "COMPLETED" | "FAILED" | "NOT_EXECUTED" | "INCONCLUSIVE";
  }
  if (from || to) {
    where.startedAt = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    };
  }

  try {
    const [total, receipts] = await Promise.all([
      prisma.evidenceReceipt.count({ where }),
      prisma.evidenceReceipt.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: pageSize,
        include: {
          passport: {
            select: {
              jti: true,
              purpose: true,
              subject: true,
              agentId: true,
              agent: {
                select: {
                  name: true,
                },
              },
            },
          },
          decision: {
            select: {
              decisionId: true,
              decision: true,
              reason: true,
              capability: true,
              resource: true,
              intent: true,
              policyHash: true,
              policyVersion: true,
            },
          },
          signingKey: {
            select: { keyId: true },
          },
        },
      }),
    ]);

    const formatted = receipts.map((r) => ({
      receiptId: r.receiptId,
      passportJti: r.passport.jti,
      passportPurpose: r.passport.purpose,
      subject: r.passport.subject,
      agentId: r.passport.agentId,
      agentName: r.passport.agent?.name ?? null,
      capability: r.capability,
      resource: r.resource,
      outcome: r.outcome,
      outcomeReason: r.outcomeReason,
      errorCode: r.errorCode,
      cost:
        r.costCurrency && r.costAmount
          ? { currency: r.costCurrency, amount: r.costAmount }
          : null,
      modelId: r.modelId,
      modelProvider: r.modelProvider,
      requestFingerprint: r.requestFingerprint,
      resultArtifactHash: r.resultArtifactHash,
      approvalId: r.approvalId,
      durationMs: r.durationMs,
      startedAt: r.startedAt.toISOString(),
      completedAt: r.completedAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      signingKeyId: r.signingKey.keyId,
      signature: r.signature,
      // Full authorization decision chain
      decision: r.decision
        ? {
            decisionId: r.decision.decisionId,
            decision: r.decision.decision,
            reason: r.decision.reason,
            policyHash: r.decision.policyHash,
            policyVersion: r.decision.policyVersion,
          }
        : null,
    }));

    return NextResponse.json({
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
      receipts: formatted,
    });
  } catch (error) {
    console.error("[admin/audit-viewer] query error:", error);
    return NextResponse.json({ error: "Failed to retrieve audit records" }, { status: 500 });
  }
}
