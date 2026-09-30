import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActiveAddons, listAvailableAddons, calculateAddonCost } from "@/lib/usage-addons";

export const dynamic = "force-dynamic";

/**
 * GET /api/billing/addons
 * Returns available add-ons and user's current add-ons.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId: session.user.id },
      select: { id: true, plan: true, status: true },
    });

    if (!subscription) {
      return NextResponse.json(
        { error: "No subscription found", code: "SUBSCRIPTION_NOT_FOUND" },
        { status: 404 }
      );
    }

    const activeAddons = await getActiveAddons(subscription.id);
    const totalAddonsMonthly = await calculateAddonCost(subscription.id);

    return NextResponse.json({
      availableAddons: listAvailableAddons().map((addon) => ({
        type: addon.type,
        name: addon.name,
        description: addon.description,
        unitPrice: addon.unitPrice.toString(),
        maxQuantity: addon.maxQuantity,
      })),
      activeAddons: activeAddons.map((addon) => ({
        id: addon.id,
        type: addon.addonType,
        quantity: addon.quantity,
        monthlyPrice: addon.monthlyPriceUsd.toString(),
        activatedAt: addon.activatedAt.toISOString(),
      })),
      totalAddonsCostMonthly: totalAddonsMonthly.toFixed(2),
    });
  } catch (error) {
    console.error(`[Addons] Fetch failed userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to fetch add-ons.", code: "ADDONS_FETCH_FAILED" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/billing/addons
 * Add or update an add-on for the subscription.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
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

  const { addonType, quantity } = body as Record<string, unknown>;

  if (typeof addonType !== "string" || typeof quantity !== "number") {
    return NextResponse.json(
      { error: "addonType (string) and quantity (number) are required.", code: "INVALID_REQUEST" },
      { status: 400 }
    );
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId: session.user.id },
      select: { id: true, plan: true, status: true },
    });

    if (!subscription) {
      return NextResponse.json(
        { error: "No subscription found", code: "SUBSCRIPTION_NOT_FOUND" },
        { status: 404 }
      );
    }

    if (subscription.status !== "active") {
      return NextResponse.json(
        { error: "Subscription must be active to add-ons.", code: "SUBSCRIPTION_NOT_ACTIVE" },
        { status: 409 }
      );
    }

    const { addAddon } = await import("@/lib/usage-addons");
    const addon = await addAddon(subscription.id, addonType as any, quantity);

    return NextResponse.json({
      addon: {
        id: addon.id,
        type: addon.addonType,
        quantity: addon.quantity,
        monthlyPrice: addon.monthlyPriceUsd.toString(),
        activatedAt: addon.activatedAt.toISOString(),
      },
      message: "Add-on successfully added/updated.",
    });
  } catch (error) {
    if (error instanceof Error) {
      return NextResponse.json(
        { error: error.message, code: "ADDON_INVALID" },
        { status: 400 }
      );
    }
    console.error(`[Addons] Add-on creation failed userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to add addon.", code: "ADDON_CREATION_FAILED" },
      { status: 500 }
    );
  }
}
