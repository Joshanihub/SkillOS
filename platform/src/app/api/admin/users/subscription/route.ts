/**
 * POST /api/admin/users/subscription
 * Admin endpoint to update user subscription details (status, billing interval, trial dates).
 * Admin-only. Creates AdminAuditLog entry.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const VALID_STATUSES = ["active", "past_due", "cancelled", "trialing", "paused"] as const;
type SubscriptionStatus = (typeof VALID_STATUSES)[number];

const VALID_INTERVALS = ["monthly", "annual"] as const;
type BillingInterval = (typeof VALID_INTERVALS)[number];

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  let body: { 
    userId?: string; 
    status?: string; 
    billingInterval?: string;
    currentPeriodEnd?: string | null;
    trialEndsAt?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { userId, status, billingInterval, currentPeriodEnd, trialEndsAt } = body;

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  if (status && !VALID_STATUSES.includes(status as SubscriptionStatus)) {
    return NextResponse.json(
      { error: `Invalid status. Must be: ${VALID_STATUSES.join(", ")}` },
      { status: 400 }
    );
  }

  if (billingInterval && !VALID_INTERVALS.includes(billingInterval as BillingInterval)) {
    return NextResponse.json(
      { error: `Invalid billing interval. Must be: ${VALID_INTERVALS.join(", ")}` },
      { status: 400 }
    );
  }

  try {
    // Check if user exists
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Get current subscription state
    const existingSub = await prisma.subscription.findUnique({
      where: { userId },
      select: { 
        status: true, 
        billingInterval: true, 
        currentPeriodEnd: true,
        trialEndsAt: true 
      },
    });

    // Build update data
    const updateData: {
      status?: SubscriptionStatus;
      billingInterval?: BillingInterval;
      currentPeriodEnd?: Date | null;
      trialEndsAt?: Date | null;
    } = {};

    if (status) updateData.status = status as SubscriptionStatus;
    if (billingInterval) updateData.billingInterval = billingInterval as BillingInterval;
    if (currentPeriodEnd !== undefined) {
      updateData.currentPeriodEnd = currentPeriodEnd ? new Date(currentPeriodEnd) : null;
    }
    if (trialEndsAt !== undefined) {
      updateData.trialEndsAt = trialEndsAt ? new Date(trialEndsAt) : null;
    }

    // Upsert subscription
    await prisma.subscription.upsert({
      where: { userId },
      create: {
        userId,
        plan: "free",
        ...updateData,
      },
      update: updateData,
    });

    // Create audit log
    await prisma.adminAuditLog.create({
      data: {
        adminId: session.user.id,
        action: "user.subscription_updated",
        targetType: "subscription",
        targetId: userId,
        before: JSON.stringify(existingSub ?? {}),
        after: JSON.stringify(updateData),
      },
    });

    // Invalidate relevant caches
    try {
      const { revalidatePath } = await import("next/cache");
      revalidatePath("/admin");
      revalidatePath("/admin/users");
      revalidatePath("/dashboard", "layout");
    } catch {
      // Cache revalidation error should not block response
    }

    return NextResponse.json({
      success: true,
      userId,
      updates: updateData,
      message: `Subscription for ${user.name ?? user.email ?? userId} updated successfully`,
    });
  } catch (error) {
    console.error("[admin/users/subscription] Error:", error);
    return NextResponse.json(
      { error: "Failed to update subscription" },
      { status: 500 }
    );
  }
}
