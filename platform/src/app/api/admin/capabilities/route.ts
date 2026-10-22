import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isConfiguredAdminUser } from "@/lib/admin-access";
import {
  hasFounderCapability,
  isOperationalAdminCapability,
  isPersistedPlatformOwner,
  OPERATIONAL_ADMIN_CAPABILITIES,
} from "@/lib/platform-authorization";

const changeSchema = z.object({
  userId: z.string().min(1).max(191),
  capability: z.string().refine(isOperationalAdminCapability),
  action: z.enum(["grant", "revoke"]),
  reason: z.string().trim().min(10).max(500),
});

async function currentOwnerId(
  session: { user?: { id?: string; role?: unknown } } | null,
): Promise<string | null> {
  if (!session?.user?.id || !hasFounderCapability(session)) return null;
  return await isPersistedPlatformOwner(session.user.id) ? session.user.id : null;
}

export async function GET(): Promise<NextResponse> {
  const session = await auth();
  const ownerId = await currentOwnerId(session);
  if (!ownerId) return NextResponse.json({ error: "Platform owner access required." }, { status: 403 });

  try {
    const users = await prisma.user.findMany({
      // Ownership is its own authorization boundary. A founder may retain an
      // old `admin` role value in the database, but must never appear as an
      // operational administrator eligible for capability grants.
      where: { role: "admin", platformOwnership: null },
      select: {
        id: true,
        role: true,
        name: true,
        email: true,
        githubId: true,
        githubHandle: true,
        accountStatus: true,
        accounts: { select: { provider: true, providerAccountId: true } },
        adminCapabilityGrants: { select: { capability: true, createdAt: true, grantedById: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    const administrators = users.filter((user) => isConfiguredAdminUser(user) && user.accountStatus === "active");
    return NextResponse.json({ administrators, capabilities: OPERATIONAL_ADMIN_CAPABILITIES }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[admin/capabilities] list failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Administrator capabilities could not be loaded." }, { status: 503 });
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const session = await auth();
  const ownerId = await currentOwnerId(session);
  if (!ownerId) return NextResponse.json({ error: "Platform owner access required." }, { status: 403 });

  const parsed = changeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid capability change." }, { status: 400 });
  const { userId, capability, action, reason } = parsed.data;

  try {
    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        email: true,
        githubHandle: true,
        githubId: true,
        accountStatus: true,
        platformOwnership: { select: { id: true } },
        accounts: { select: { provider: true, providerAccountId: true } },
      },
    });
    if (!target || !isConfiguredAdminUser(target) || target.platformOwnership || target.accountStatus !== "active") {
      return NextResponse.json({ error: "Capabilities may be assigned only to active operational administrators." }, { status: 400 });
    }

    await prisma.$transaction(async (transaction) => {
      const existing = await transaction.adminCapabilityGrant.findUnique({
        where: { userId_capability: { userId, capability } },
      });
      let grantId: string | null = existing?.id ?? null;
      if (action === "grant") {
        const grant = await transaction.adminCapabilityGrant.upsert({
          where: { userId_capability: { userId, capability } },
          create: { userId, capability, grantedById: ownerId },
          update: { grantedById: ownerId },
          select: { id: true },
        });
        grantId = grant.id;
      } else {
        await transaction.adminCapabilityGrant.deleteMany({ where: { userId, capability } });
      }

      await transaction.adminAuditLog.create({
        data: {
          adminId: ownerId,
          action: `admin_capability.${action}`,
          targetType: "admin_capability",
          targetId: grantId ?? `${userId}:${capability}`,
          before: JSON.stringify({ userId, capability, granted: Boolean(existing) }),
          after: JSON.stringify({ userId, capability, granted: action === "grant", reason }),
        },
      });
    });

    return NextResponse.json({ success: true, userId, capability, granted: action === "grant" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[admin/capabilities] update failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Administrator capability change was not saved." }, { status: 503 });
  }
}
