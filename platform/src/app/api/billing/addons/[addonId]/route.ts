import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { removeAddon, updateAddonQuantity } from "@/lib/usage-addons";

export const dynamic = "force-dynamic";

/**
 * DELETE /api/billing/addons/[addonId]
 * Remove (deactivate) an add-on.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ addonId: string }> }
): Promise<NextResponse> {
  const { addonId } = await params;
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    // Verify ownership: the add-on must belong to user's subscription
    const addon = await prisma.usageAddon.findUnique({
      where: { id: addonId },
      select: {
        id: true,
        subscription: {
          select: { userId: true },
        },
      },
    });

    if (!addon) {
      return NextResponse.json(
        { error: "Add-on not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    if (addon.subscription.userId !== session.user.id) {
      return NextResponse.json(
        { error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    await removeAddon(addonId);

    return NextResponse.json({
      message: "Add-on successfully removed.",
      addonId,
    });
  } catch (error) {
    console.error(`[Addons] Removal failed addonId=${addonId} userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to remove add-on.", code: "ADDON_REMOVAL_FAILED" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/billing/addons/[addonId]
 * Update add-on quantity.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ addonId: string }> }
): Promise<NextResponse> {
  const { addonId } = await params;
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

  const { quantity } = body as Record<string, unknown>;

  if (typeof quantity !== "number") {
    return NextResponse.json(
      { error: "quantity (number) is required.", code: "INVALID_REQUEST" },
      { status: 400 }
    );
  }

  if (quantity < 0 || !Number.isInteger(quantity)) {
    return NextResponse.json(
      { error: "quantity must be a non-negative integer.", code: "INVALID_REQUEST" },
      { status: 400 }
    );
  }

  try {
    // Verify ownership
    const addon = await prisma.usageAddon.findUnique({
      where: { id: addonId },
      select: {
        id: true,
        subscription: {
          select: { userId: true },
        },
      },
    });

    if (!addon) {
      return NextResponse.json(
        { error: "Add-on not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    if (addon.subscription.userId !== session.user.id) {
      return NextResponse.json(
        { error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    const updated = await updateAddonQuantity(addonId, quantity);

    return NextResponse.json({
      addon: {
        id: updated.id,
        type: updated.addonType,
        quantity: updated.quantity,
        monthlyPrice: updated.monthlyPriceUsd.toString(),
      },
      message: "Add-on quantity successfully updated.",
    });
  } catch (error) {
    if (error instanceof Error) {
      return NextResponse.json(
        { error: error.message, code: "ADDON_INVALID" },
        { status: 400 }
      );
    }
    console.error(`[Addons] Update failed addonId=${addonId} userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to update add-on.", code: "ADDON_UPDATE_FAILED" },
      { status: 500 }
    );
  }
}
