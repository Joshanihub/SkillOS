import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
const revokeSchema = z.object({ id: z.string().trim().min(1).max(128) }).strict();

async function currentUserId(): Promise<string | null> {
  try { return (await auth())?.user?.id ?? null; } catch { return null; }
}

/** Lists only the caller's active delegated action scopes. */
export async function GET(): Promise<NextResponse> {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Authentication required.", code: "AUTH_REQUIRED" }, { status: 401 });
  try {
    const delegations = await prisma.userActionDelegation.findMany({ where: { userId, revokedAt: null }, select: { id: true, deploymentId: true, action: true, scope: true, createdAt: true }, orderBy: { createdAt: "desc" } });
    return NextResponse.json({ delegations: delegations.map((delegation) => ({ ...delegation, createdAt: delegation.createdAt.toISOString() })) });
  } catch (error) {
    console.error("[delegations] unavailable", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Delegations are temporarily unavailable.", code: "DELEGATION_UNAVAILABLE" }, { status: 503 });
  }
}

/** Revokes one owned delegation. This is idempotent for an already-revoked record. */
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Authentication required.", code: "AUTH_REQUIRED" }, { status: 401 });
  const parsed = revokeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A delegation id is required.", code: "INVALID_BODY" }, { status: 400 });
  try {
    const delegation = await prisma.userActionDelegation.findFirst({ where: { id: parsed.data.id, userId } });
    if (!delegation) return NextResponse.json({ error: "Delegation not found.", code: "NOT_FOUND" }, { status: 404 });
    if (!delegation.revokedAt) await prisma.userActionDelegation.update({ where: { id: delegation.id }, data: { revokedAt: new Date() } });
    return NextResponse.json({ revoked: true, id: delegation.id });
  } catch (error) {
    console.error("[delegations] revoke unavailable", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Delegation could not be revoked.", code: "DELEGATION_UNAVAILABLE" }, { status: 503 });
  }
}
