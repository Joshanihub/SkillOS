import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { describePlanEntitlements, invalidateApiKeyCache, isPlan } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { hasFounderCapability } from "@/lib/platform-authorization";
import { resolveEffectivePlan } from "@/lib/plan-registry";
import { effectivePlanAfterOneOffPaystackExpiry } from "@/lib/subscription-lifecycle";

export const dynamic = "force-dynamic";

const CreateOverrideSchema = z.object({
  userId: z.string().min(1).max(128),
  plan: z.string().refine(isPlan, "Choose a plan in the canonical plan registry."),
  kind: z.enum(["manual_extension", "customer_offer"]),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  reason: z.string().trim().min(10).max(1000),
  customerDescription: z.string().trim().max(500).optional(),
  internalNote: z.string().trim().max(2000).optional(),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id || !hasFounderCapability(session)) {
    return NextResponse.json({ error: "Platform owner access required." }, { status: 403 });
  }

  const search = request.nextUrl.searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const page = Math.max(1, Number.parseInt(request.nextUrl.searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(request.nextUrl.searchParams.get("pageSize") ?? "20", 10) || 20));
  const where = search ? {
    OR: [
      { name: { contains: search, mode: "insensitive" as const } },
      { email: { contains: search, mode: "insensitive" as const } },
      { githubHandle: { contains: search, mode: "insensitive" as const } },
    ],
  } : {};

  const [customers, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: { createdAt: "desc" },
      select: {
        id: true, name: true, email: true, githubHandle: true, role: true, createdAt: true,
        platformOwnership: { select: { id: true } },
        subscription: { select: { plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodStart: true, currentPeriodEnd: true, billingInterval: true, cancelAtPeriodEnd: true } },
        accessOverrides: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, plan: true, kind: true, status: true, startsAt: true, endsAt: true, reason: true, customerDescription: true, createdAt: true, revokedAt: true, revokeReason: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);
  const now = new Date();
  const activeGrants = await prisma.accessOverride.findMany({
    where: {
      userId: { in: customers.map((customer) => customer.id) },
      status: { in: ["active", "scheduled"] },
      startsAt: { lte: now },
      endsAt: { gt: now },
    },
    select: { userId: true, plan: true, endsAt: true },
  });
  const grantByUser = new Map(activeGrants.map((grant) => [grant.userId, grant]));
  return NextResponse.json({
    customers: customers.map(({ platformOwnership, ...customer }) => ({
      ...customer,
      role: platformOwnership ? "platform_owner" : customer.role,
      effectivePlan: resolveEffectivePlan(
        effectivePlanAfterOneOffPaystackExpiry(customer.subscription),
        grantByUser.get(customer.id)?.plan,
      ),
      activeGrantEndsAt: grantByUser.get(customer.id)?.endsAt ?? null,
      effectiveEntitlements: describePlanEntitlements(resolveEffectivePlan(
        effectivePlanAfterOneOffPaystackExpiry(customer.subscription),
        grantByUser.get(customer.id)?.plan,
      )),
    })),
    page, pageSize, total,
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id || !hasFounderCapability(session)) {
    return NextResponse.json({ error: "Platform owner access required." }, { status: 403 });
  }
  const parsed = CreateOverrideSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid access grant.", details: parsed.error.flatten() }, { status: 400 });

  const grant = parsed.data;
  const startsAt = new Date(grant.startsAt);
  const endsAt = new Date(grant.endsAt);
  if (endsAt <= startsAt) return NextResponse.json({ error: "End date must be later than start date." }, { status: 400 });

  const customer = await prisma.user.findUnique({ where: { id: grant.userId }, select: { id: true } });
  if (!customer) return NextResponse.json({ error: "Customer account not found." }, { status: 404 });

  const now = new Date();
  const status = startsAt > now ? "scheduled" : "active";
  try {
    const created = await prisma.$transaction(async (transaction) => {
      const overlap = await transaction.accessOverride.findFirst({
        where: {
          userId: grant.userId,
          status: { in: ["scheduled", "active"] },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { id: true },
      });
      if (overlap) throw new Error("OVERRIDE_OVERLAP");
      const override = await transaction.accessOverride.create({
        data: {
          userId: grant.userId, plan: grant.plan, kind: grant.kind, status,
          startsAt, endsAt, reason: grant.reason,
          customerDescription: grant.customerDescription || null,
          internalNote: grant.internalNote || null,
          createdById: session.user.id,
        },
      });
      await transaction.adminAuditLog.create({
        data: {
          adminId: session.user.id, action: `founder.${grant.kind}_created`, targetType: "access_override", targetId: override.id,
          before: JSON.stringify({
            purchasedPlanAtCreation: effectivePlanAfterOneOffPaystackExpiry(
              await transaction.subscription.findUnique({
                where: { userId: grant.userId },
                select: { id: true, plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true },
              }),
            ),
          }),
          after: JSON.stringify({ userId: grant.userId, plan: grant.plan, startsAt, endsAt, status, reason: grant.reason }),
        },
      });
      return override;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    const apiKeys = await prisma.apiKey.findMany({ where: { userId: grant.userId }, select: { keyHash: true } });
    await Promise.all(apiKeys.map((apiKey) => invalidateApiKeyCache(apiKey.keyHash)));
    return NextResponse.json({ override: created, billingChanged: false }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "OVERRIDE_OVERLAP") {
      return NextResponse.json({ error: "This customer already has an overlapping active or scheduled access grant. Revoke or reschedule it first." }, { status: 409 });
    }
    if (error && typeof error === "object" && "code" in error && error.code === "P2034") {
      return NextResponse.json({ error: "A concurrent access grant changed this customer's schedule. Reload and try again." }, { status: 409 });
    }
    console.error("[founder/subscriptions] access grant creation failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Could not create access grant." }, { status: 500 });
  }
}
