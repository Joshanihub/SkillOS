import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { invalidateApiKeyCache } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { hasFounderCapability } from "@/lib/platform-authorization";

const RevokeSchema = z.object({ reason: z.string().trim().min(10).max(1000) });

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ overrideId: string }> },
): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id || !hasFounderCapability(session)) {
    return NextResponse.json({ error: "Platform owner access required." }, { status: 403 });
  }
  const { overrideId } = await context.params;
  const parsed = RevokeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "A revocation reason of 10 to 1000 characters is required." }, { status: 400 });

  const revokedAt = new Date();
  const updated = await prisma.$transaction(async (transaction) => {
    const existing = await transaction.accessOverride.findUnique({ where: { id: overrideId } });
    if (!existing) return null;
    if (existing.status === "revoked") return existing;
    const revoked = await transaction.accessOverride.update({
      where: { id: overrideId },
      data: { status: "revoked", revokedAt, revokedById: session.user.id, revokeReason: parsed.data.reason },
    });
    await transaction.adminAuditLog.create({
      data: {
        adminId: session.user.id, action: "founder.access_override_revoked", targetType: "access_override", targetId: existing.id,
        before: JSON.stringify({ status: existing.status, plan: existing.plan, endsAt: existing.endsAt }),
        after: JSON.stringify({ status: "revoked", revokedAt, reason: parsed.data.reason }),
      },
    });
    return revoked;
  });
  if (!updated) return NextResponse.json({ error: "Access grant not found." }, { status: 404 });
  const apiKeys = await prisma.apiKey.findMany({ where: { userId: updated.userId }, select: { keyHash: true } });
  await Promise.all(apiKeys.map((apiKey) => invalidateApiKeyCache(apiKey.keyHash)));
  return NextResponse.json({ override: updated, billingChanged: false });
}
