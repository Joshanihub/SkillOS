import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { invalidateApiKeyCache } from "@/lib/entitlements";

/** Founder-controlled account suspension; subscription and billing state are untouched. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "platform_owner") {
    return NextResponse.json({ error: "Platform owner access required", code: "FORBIDDEN" }, { status: 403 });
  }

  let body: { userId?: unknown; status?: unknown; reason?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON", code: "INVALID_JSON" }, { status: 400 });
  }

  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const status = body.status;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!userId || (status !== "active" && status !== "suspended") || reason.length < 8 || reason.length > 500) {
    return NextResponse.json({ error: "Provide a userId, status of active or suspended, and a reason of 8–500 characters.", code: "INVALID_ACCOUNT_STATUS" }, { status: 400 });
  }

  try {
    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, accountStatus: true, platformOwnership: { select: { id: true } } },
    });
    if (!target) return NextResponse.json({ error: "Account not found", code: "NOT_FOUND" }, { status: 404 });
    if (target.platformOwnership) {
      return NextResponse.json({ error: "The platform owner account cannot be suspended here", code: "PROTECTED_OWNER" }, { status: 403 });
    }

    const changed = target.accountStatus !== status;
    if (!changed) return NextResponse.json({ success: true, status, changed: false });

    const keys = await prisma.apiKey.findMany({ where: { userId }, select: { keyHash: true } });
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          accountStatus: status,
          suspendedAt: status === "suspended" ? new Date() : null,
          suspensionReason: status === "suspended" ? reason : null,
        },
      }),
      prisma.session.deleteMany({ where: { userId } }),
      prisma.oAuthRefreshToken.deleteMany({ where: { userId } }),
      prisma.adminAuditLog.create({ data: {
        adminId: session.user.id,
        action: status === "suspended" ? "user.account_suspended" : "user.account_reactivated",
        targetType: "user",
        targetId: userId,
        before: JSON.stringify({ accountStatus: target.accountStatus }),
        after: JSON.stringify({ accountStatus: status, reason }),
      } }),
    ]);
    await Promise.all(keys.map(({ keyHash }) => invalidateApiKeyCache(keyHash)));
    return NextResponse.json({ success: true, status, changed: true });
  } catch (error) {
    console.error("[admin/users/account-status] update failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Account status update failed", code: "ACCOUNT_STATUS_UPDATE_FAILED" }, { status: 500 });
  }
}
