import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  sessionId: z.string().trim().min(1).max(160),
  deploymentId: z.string().trim().min(3).max(120).regex(/^[a-z0-9][a-z0-9_-]*$/i),
  action: z.string().trim().min(1).max(160).regex(/^[a-z0-9][a-z0-9_.:-]*$/i),
  description: z.string().trim().min(1).max(8_000),
  details: z.record(z.string(), z.unknown()).optional(),
  userCanDelegate: z.boolean().default(false),
  delegateScope: z.record(z.string(), z.unknown()).optional(),
  requireTypedConfirmation: z.string().trim().min(1).max(500).optional(),
  timeoutSeconds: z.number().int().min(15).max(86_400).default(300),
}).strict();

async function currentUserId(): Promise<string | null> {
  try { return (await auth())?.user?.id ?? null; } catch { return null; }
}

/** Creates an approval record; callers must provide a stable idempotency key. No action is executed here. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Authentication required.", code: "AUTH_REQUIRED" }, { status: 401 });
  const idempotencyKey = request.headers.get("idempotency-key")?.trim();
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 200) return NextResponse.json({ error: "An Idempotency-Key header of 8 to 200 characters is required.", code: "IDEMPOTENCY_KEY_REQUIRED" }, { status: 400 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid approval request.", code: "INVALID_BODY" }, { status: 400 });

  const payload = parsed.data;
  const storedKey = createHash("sha256").update(`${userId}:${idempotencyKey}`).digest("hex");
  try {
    const existing = await prisma.approvalRequest.findUnique({ where: { idempotencyKey: storedKey } });
    if (existing) {
      return NextResponse.json({ request: serialize(existing), idempotentReplay: true }, { status: 200 });
    }
    const requestRecord = await prisma.approvalRequest.create({ data: {
      idempotencyKey: storedKey, userId, sessionId: payload.sessionId, deploymentId: payload.deploymentId, action: payload.action,
      description: payload.description, details: payload.details as Prisma.InputJsonValue | undefined,
      delegationAllowed: payload.userCanDelegate, delegationScope: payload.delegateScope as Prisma.InputJsonValue | undefined,
      requiredConfirmation: payload.requireTypedConfirmation, expiresAt: new Date(Date.now() + payload.timeoutSeconds * 1_000),
    } });
    return NextResponse.json({ request: serialize(requestRecord), idempotentReplay: false }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await prisma.approvalRequest.findUnique({ where: { idempotencyKey: storedKey } });
      if (existing) return NextResponse.json({ request: serialize(existing), idempotentReplay: true }, { status: 200 });
    }
    console.error("[approvals/request] unavailable", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Approval service is temporarily unavailable.", code: "APPROVAL_UNAVAILABLE" }, { status: 503 });
  }
}

function serialize(record: { id: string; deploymentId: string; action: string; status: string; expiresAt: Date; delegationAllowed: boolean; requiredConfirmation: string | null }): object {
  return { id: record.id, deploymentId: record.deploymentId, action: record.action, status: record.status, expiresAt: record.expiresAt.toISOString(), delegationAllowed: record.delegationAllowed, requiresTypedConfirmation: Boolean(record.requiredConfirmation) };
}
