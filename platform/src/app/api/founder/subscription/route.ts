import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { hasFounderCapability } from "@/lib/platform-authorization";
import { prisma } from "@/lib/prisma";
import { describeEffectiveEntitlements, invalidateApiKeyCache, isPlan } from "@/lib/entitlements";
import { isFounderPlanSelectionActive, resolveFounderSelectedPlan } from "@/lib/plan-registry";
import { effectivePlanAfterOneOffPaystackExpiry } from "@/lib/subscription-lifecycle";

export const dynamic = "force-dynamic";

const UpdateSelectionSchema = z.object({
  selectedPlan: z.string().refine(isPlan, "Select a plan in the canonical plan registry."),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime().nullable(),
  nonExpiring: z.boolean(),
  reason: z.string().trim().min(10).max(500),
}).superRefine((value, context) => {
  const startsAt = new Date(value.startsAt);
  const endsAt = value.endsAt ? new Date(value.endsAt) : null;
  if (value.nonExpiring && endsAt) {
    context.addIssue({ code: "custom", path: ["endsAt"], message: "A non-expiring selection cannot have an end date." });
  }
  if (!value.nonExpiring && (!endsAt || endsAt <= startsAt)) {
    context.addIssue({ code: "custom", path: ["endsAt"], message: "Choose an end date later than the start date." });
  }
});

async function getFounderId(sessionUserId: string) {
  const owner = await prisma.platformOwnership.findUnique({
    where: { id: "primary" },
    select: { userId: true, assignedAt: true },
  });
  return owner?.userId === sessionUserId ? owner : null;
}

export async function GET(): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id || !hasFounderCapability(session)) {
    return NextResponse.json({ error: "Platform owner access required." }, { status: 403 });
  }

  try {
    const owner = await getFounderId(session.user.id);
    if (!owner) return NextResponse.json({ error: "Platform owner record is unavailable." }, { status: 403 });
    const [subscription, selection, activeOverride] = await Promise.all([
      prisma.subscription.findUnique({
        where: { userId: owner.userId },
        select: { plan: true, status: true, currentPeriodStart: true, currentPeriodEnd: true, paymentProvider: true, paymentSubscriptionId: true, cancelAtPeriodEnd: true },
      }),
      prisma.founderSubscriptionSelection.findUnique({ where: { userId: owner.userId } }),
      prisma.accessOverride.findFirst({
        where: { userId: owner.userId, status: "active", startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" }, select: { plan: true, startsAt: true, endsAt: true },
      }),
    ]);

    const billingPlan = effectivePlanAfterOneOffPaystackExpiry(subscription);
    const currentSelection = selection ? {
      plan: selection.selectedPlan,
      startsAt: selection.startsAt,
      endsAt: selection.endsAt,
    } : null;
    const effectivePlan = resolveFounderSelectedPlan(billingPlan, activeOverride?.plan, currentSelection);
    const selectionActive = isFounderPlanSelectionActive(currentSelection);
    const accessSource = selectionActive ? "founder_selection" : activeOverride ? "administrative_override" : "billing_subscription";

    return NextResponse.json({
      founderAccess: { active: true, source: "platform_ownership", nonExpiring: true, assignedAt: owner.assignedAt },
      billingSubscription: {
        plan: billingPlan,
        status: subscription?.status ?? "not_provisioned",
        paymentProvider: subscription?.paymentProvider ?? null,
        currentPeriodStart: subscription?.currentPeriodStart ?? null,
        currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
        cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd ?? false,
      },
      selection: selection ? { ...selection, nonExpiring: selection.endsAt === null } : null,
      effectiveAccessPlan: effectivePlan,
      accessSource,
      selectionActive,
      effectiveEntitlements: describeEffectiveEntitlements(effectivePlan, true),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[founder/subscription] read failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Founder subscription settings could not be loaded." }, { status: 503 });
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id || !hasFounderCapability(session)) {
    return NextResponse.json({ error: "Platform owner access required." }, { status: 403 });
  }

  const parsed = UpdateSelectionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid founder plan selection.", details: parsed.error.flatten() }, { status: 400 });
  const selection = parsed.data;
  const startsAt = new Date(selection.startsAt);
  const endsAt = selection.endsAt ? new Date(selection.endsAt) : null;

  try {
    const owner = await getFounderId(session.user.id);
    if (!owner) return NextResponse.json({ error: "Platform owner record is unavailable." }, { status: 403 });
    const keyHashes = await prisma.apiKey.findMany({ where: { userId: owner.userId }, select: { keyHash: true } });
    const saved = await prisma.$transaction(async (transaction) => {
      const before = await transaction.founderSubscriptionSelection.findUnique({ where: { userId: owner.userId } });
      const after = await transaction.founderSubscriptionSelection.upsert({
        where: { userId: owner.userId },
        create: { userId: owner.userId, selectedPlan: selection.selectedPlan, startsAt, endsAt, updatedById: session.user.id },
        update: { selectedPlan: selection.selectedPlan, startsAt, endsAt, updatedById: session.user.id },
      });
      await transaction.adminAuditLog.create({ data: {
        adminId: session.user.id,
        action: "founder.subscription_selection_updated",
        targetType: "founder_subscription_selection",
        targetId: after.id,
        before: before ? JSON.stringify({ selectedPlan: before.selectedPlan, startsAt: before.startsAt, endsAt: before.endsAt }) : null,
        after: JSON.stringify({ selectedPlan: after.selectedPlan, startsAt: after.startsAt, endsAt: after.endsAt, nonExpiring: after.endsAt === null, reason: selection.reason }),
      } });
      return after;
    });
    await Promise.all(keyHashes.map(({ keyHash }) => invalidateApiKeyCache(keyHash)));

    const billingSubscription = await prisma.subscription.findUnique({
      where: { userId: owner.userId },
      select: { plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true },
    });
    const billingPlan = effectivePlanAfterOneOffPaystackExpiry(billingSubscription);
    const activeOverride = await prisma.accessOverride.findFirst({
      where: { userId: owner.userId, status: "active", startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" }, select: { plan: true },
    });
    const currentSelection = { plan: saved.selectedPlan, startsAt: saved.startsAt, endsAt: saved.endsAt };
    const effectivePlan = resolveFounderSelectedPlan(billingPlan, activeOverride?.plan, currentSelection);

    return NextResponse.json({
      success: true,
      selection: { ...saved, nonExpiring: saved.endsAt === null },
      billingSubscription: { plan: billingPlan, status: billingSubscription?.status ?? "not_provisioned" },
      effectiveAccessPlan: effectivePlan,
      selectionActive: isFounderPlanSelectionActive(currentSelection),
      accessSource: isFounderPlanSelectionActive(currentSelection) ? "founder_selection" : activeOverride ? "administrative_override" : "billing_subscription",
      founderAccess: { active: true, source: "platform_ownership", nonExpiring: true, assignedAt: owner.assignedAt },
      effectiveEntitlements: describeEffectiveEntitlements(effectivePlan, true),
      billingChanged: false,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[founder/subscription] update failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Founder plan selection was not saved." }, { status: 503 });
  }
}
