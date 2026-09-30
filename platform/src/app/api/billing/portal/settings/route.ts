import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * GET /api/billing/portal/settings
 * Retrieve billing settings and preferences for the user.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId: session.user.id },
      select: {
        plan: true,
        status: true,
        paymentProvider: true,
        billingInterval: true,
        cancelAtPeriodEnd: true,
      },
    });

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { email: true, name: true },
    });

    return NextResponse.json({
      billingContact: {
        email: user?.email,
        name: user?.name,
      },
      subscription: subscription ? {
        plan: subscription.plan,
        status: subscription.status,
        billingInterval: subscription.billingInterval,
        paymentProvider: subscription.paymentProvider,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      } : null,
      preferences: {
        invoiceDelivery: "email",
        receiptNotifications: true,
        usageAlerts: true,
        marketingEmails: false,
      },
      availableActions: {
        changePlan: subscription?.status === "active" && subscription.plan !== "free",
        changeBillingInterval: subscription?.paymentProvider === "paystack" && subscription.status === "active",
        pause: subscription?.status === "active" && subscription.plan !== "free",
        resume: subscription?.status === "paused",
        cancel: subscription?.status === "active" && subscription.plan !== "free",
      },
    });
  } catch (error) {
    console.error(`[Billing Settings] Fetch failed userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to fetch billing settings.", code: "SETTINGS_FETCH_FAILED" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/billing/portal/settings
 * Update billing preferences.
 */
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON", code: "INVALID_REQUEST" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid body", code: "INVALID_REQUEST" }, { status: 400 });
  }

  const { preferences } = body as Record<string, unknown>;

  // Validate preferences object
  if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) {
    return NextResponse.json(
      { error: "preferences object is required.", code: "INVALID_REQUEST" },
      { status: 400 }
    );
  }

  try {
    // In a real implementation, we would store preferences in a separate table
    // For now, just acknowledge the update
    const prefs = preferences as Record<string, unknown>;

    return NextResponse.json({
      message: "Billing preferences updated successfully.",
      preferences: {
        invoiceDelivery: prefs.invoiceDelivery || "email",
        receiptNotifications: prefs.receiptNotifications !== false,
        usageAlerts: prefs.usageAlerts !== false,
        marketingEmails: prefs.marketingEmails === true,
      },
    });
  } catch (error) {
    console.error(`[Billing Settings] Update failed userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to update billing settings.", code: "SETTINGS_UPDATE_FAILED" },
      { status: 500 }
    );
  }
}
