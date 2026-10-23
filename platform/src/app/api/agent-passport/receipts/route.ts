import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Evidence Receipt Export — Phase C, item 2
 *
 * GET /api/agent-passport/receipts
 *
 * Returns recorded outcome assertions with Ed25519 signatures over the exported
 * fields. Signature verification detects edits relative to the supplied key;
 * it does not independently prove execution or establish key ownership.
 *
 * Access:
 *   - Admin: all receipts, all outcomes, all passports
 *   - Authenticated user: receipts for passports they own or issued
 *   - Unauthenticated: 401
 *
 * Privacy:
 *   - Request bodies are never stored (stored as SHA-256 fingerprints only)
 *   - Model configs are stored as hashes only
 *   - Sensitive provider credentials never appear in receipts
 */

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  passportJti: z.string().min(1).max(128).optional(),
  capability: z.string().min(1).max(128).optional(),
  outcome: z.enum(["COMPLETED", "FAILED", "NOT_EXECUTED", "INCONCLUSIVE"]).optional(),
  since: z.coerce.date().optional(),
  until: z.coerce.date().optional(),
  /** Export format: "json" (default) or "jsonl" (one receipt per line, for streaming audit tools) */
  format: z.enum(["json", "jsonl"]).default("json"),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  // Authentication required — no public access to evidence receipts
  let session: { user: { id?: string; role?: string } } | null = null;
  try {
    session = await auth();
  } catch (error) {
    console.error("[receipts] Auth failed:", error instanceof Error ? error.message : "unknown");
  }
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Authentication required.", code: "UNAUTHENTICATED" }, { status: 401 });
  }

  const parsedQuery = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: parsedQuery.error.issues[0]?.message ?? "Invalid query.", code: "INVALID_QUERY" },
      { status: 400 },
    );
  }

  const isAdmin = session.user.role === "platform_owner";
  const { page, limit, passportJti, capability, outcome, since, until, format } = parsedQuery.data;

  // Build Prisma where clause
  const where: Record<string, unknown> = {};

  if (!isAdmin) {
    // Non-admins may only see receipts for passports they issued or own.
    where.passport = { OR: [{ subject: session.user.id }, { issuer: session.user.id }] };
  }
  if (passportJti) {
    where.passport = {
      ...(typeof where.passport === "object" && where.passport !== null ? (where.passport as Record<string, unknown>) : {}),
      jti: passportJti,
    };
  }
  if (capability) where.capability = capability;
  if (outcome) where.outcome = outcome;
  if (since || until) {
    where.startedAt = {
      ...(since ? { gte: since } : {}),
      ...(until ? { lte: until } : {}),
    };
  }

  try {
    const [receipts, total] = await Promise.all([
      prisma.evidenceReceipt.findMany({
        where,
        orderBy: { startedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        // Select: never include raw request/response bodies — those are hashes only
        select: {
          id: true,
          receiptId: true,
          decisionId: true,
          passportId: true,
          passport: { select: { jti: true } },
          policyHash: true,
          capability: true,
          resource: true,
          requestFingerprint: true,
          requestMethod: true,
          requestPath: true,
          modelId: true,
          modelProvider: true,
          modelConfigHash: true,
          resultArtifactHash: true,
          resultSize: true,
          approvalId: true,
          outcome: true,
          outcomeReason: true,
          errorCode: true,
          startedAt: true,
          completedAt: true,
          durationMs: true,
          signature: true,
          recordSource: true,
          recordedByUserId: true,
          costCurrency: true,
          costAmount: true,
          signingKey: { select: { keyId: true, publicKey: true } },
          createdAt: true,
        },
      }),
      prisma.evidenceReceipt.count({ where }),
    ]);

    const formattedReceipts = receipts.map((r) => {
      const { passportId: _passportId, passport, signingKey, costCurrency, costAmount, ...rest } = r;
      return {
        ...rest,
        passportJti: passport?.jti ?? null,
        signingKeyId: signingKey.keyId,
        signingPublicKeyHex: Buffer.from(signingKey.publicKey).toString("hex"),
        cost: costCurrency !== null && costAmount !== null
          ? { currency: costCurrency, amount: costAmount }
          : null,
      };
    });

    const pagination = { page, limit, total, totalPages: Math.ceil(total / limit) };

    if (format === "jsonl") {
      // JSONL format: one JSON object per line, suitable for streaming audit log ingestors
      const lines = formattedReceipts.map((r) => JSON.stringify(r)).join("\n");
      return new NextResponse(lines, {
        status: 200,
        headers: {
          "Content-Type": "application/x-ndjson",
          "Cache-Control": "no-store",
          "X-Total-Count": String(total),
          "X-Page": String(page),
          "X-Total-Pages": String(Math.ceil(total / limit)),
        },
      });
    }

    return NextResponse.json(
      { receipts: formattedReceipts, pagination },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[receipts] Query failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json(
      { error: "Evidence receipts temporarily unavailable.", code: "RECEIPTS_UNAVAILABLE" },
      { status: 503 },
    );
  }
}

/**
 * GET /api/agent-passport/receipts/[receiptId] — fetch a single receipt
 * POST /api/evidence/collect — records an authenticated submitter assertion
 *
 * Both are in the [receiptId] sub-route and the collect route respectively.
 * This file handles bulk export.
 */
