/**
 * POST /api/admin/users/plan
 * Admin override to manually change a user's subscription plan.
 * Used for support purposes (refunds, upgrades, customer service).
 * Admin-only. Creates AdminAuditLog entry.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const VALID_PLANS = ["free", "pro", "team", "enterprise"] as const;
type Plan = (typeof VALID_PLANS)[number];

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  let body: { userId?: string; plan?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { userId, plan } = body;

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  if (!plan || !VALID_PLANS.includes(plan as Plan)) {
    return NextResponse.json(
      { error: `Invalid plan. Must be: ${VALID_PLANS.join(", ")}` },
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
      select: { plan: true, status: true },
    });

    // Upsert subscription
    await prisma.subscription.upsert({
      where: { userId },
      create: {
        userId,
        plan: plan as Plan,
        status: "active",
      },
      update: {
        plan: plan as Plan,
        status: "active",
      },
    });

    // Create audit log
    await prisma.adminAuditLog.create({
      data: {
        adminId: session.user.id,
        action: "user.plan_changed",
        targetType: "user",
        targetId: userId,
        before: JSON.stringify({
          plan: existingSub?.plan ?? "free",
          status: existingSub?.status ?? "active",
        }),
        after: JSON.stringify({ plan, status: "active" }),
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
      plan,
      message: `User ${user.name ?? user.email ?? userId} plan changed to ${plan}`,
    });
  } catch (error) {
    console.error("[admin/users/plan] Error changing plan:", error);
    return NextResponse.json(
      { error: "Failed to change user plan" },
      { status: 500 }
    );
  }
}
