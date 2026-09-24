import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const responseSchema = z.object({ requestId: z.string().trim().min(1).max(128), approved: z.boolean(), delegate: z.boolean().default(false), typedConfirmation: z.string().trim().max(500).optional() }).strict();

async function currentUserId(): Promise<string | null> {
  try { return (await auth())?.user?.id ?? null; } catch { return null; }
}

/** Resolves one owned pending request atomically. It records a decision but never executes an external action. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Authentication required.", code: "AUTH_REQUIRED" }, { status: 401 });
  const parsed = responseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid approval response.", code: "INVALID_BODY" }, { status: 400 });
  const response = parsed.data;

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const approval = await transaction.approvalRequest.findUnique({ where: { id: response.requestId } });
      if (!approval || approval.userId !== userId) return { code: "NOT_FOUND" as const };
      if (approval.status !== "pending") return { code: "ALREADY_RESOLVED" as const };
      if (approval.expiresAt <= new Date()) {
        await transaction.approvalRequest.updateMany({ where: { id: approval.id, status: "pending" }, data: { status: "expired", resolvedAt: new Date() } });
        return { code: "EXPIRED" as const };
      }
      if (approval.requiredConfirmation && (!response.approved || response.typedConfirmation !== approval.requiredConfirmation)) return { code: "CONFIRMATION_REQUIRED" as const };
      if (response.delegate && (!response.approved || !approval.delegationAllowed)) return { code: "DELEGATION_NOT_ALLOWED" as const };
      const updated = await transaction.approvalRequest.updateMany({ where: { id: approval.id, status: "pending" }, data: { status: response.approved ? "approved" : "denied", typedConfirmation: response.typedConfirmation, userDelegated: response.approved && response.delegate, resolvedAt: new Date() } });
      if (updated.count !== 1) return { code: "ALREADY_RESOLVED" as const };
      let delegationId: string | null = null;
      if (response.approved && response.delegate) {
        const delegation = await transaction.userActionDelegation.create({ data: { userId, deploymentId: approval.deploymentId, action: approval.action, scope: approval.delegationScope ?? undefined } });
        delegationId = delegation.id;
      }
      return { code: "RESOLVED" as const, status: response.approved ? "approved" : "denied", delegationId };
    });
    const status = result.code === "RESOLVED" ? 200 : result.code === "NOT_FOUND" ? 404 : result.code === "EXPIRED" ? 410 : result.code === "ALREADY_RESOLVED" ? 409 : 400;
    if (result.code !== "RESOLVED") return NextResponse.json({ error: result.code.replaceAll("_", " ").toLowerCase(), code: result.code }, { status });
    return NextResponse.json({ status: result.status, delegationId: result.delegationId, execution: "not_started" });
  } catch (error) {
    console.error("[approvals/respond] unavailable", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Approval service is temporarily unavailable.", code: "APPROVAL_UNAVAILABLE" }, { status: 503 });
  }
}
