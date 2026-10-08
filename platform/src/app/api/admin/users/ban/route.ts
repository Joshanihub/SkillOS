/**
 * POST /api/admin/users/ban
 * Admin endpoint to ban/suspend a user account.
 * Sets a banned flag or account status. Admin-only. Creates AdminAuditLog entry.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  let body: { userId?: string; banned?: boolean; reason?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { userId, banned, reason } = body;

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  if (typeof banned !== "boolean") {
    return NextResponse.json({ error: "banned must be a boolean" }, { status: 400 });
  }

  // Prevent admin from banning themselves
  if (userId === session.user.id) {
    return NextResponse.json(
      { error: "Cannot ban yourself" },
      { status: 400 }
    );
  }

  try {
    // Get current user state
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { 
        id: true, 
        name: true, 
        email: true,
        subscription: {
          select: { status: true }
        }
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const currentStatus = user.subscription?.status ?? "active";

    // Update subscription status to "cancelled" if banning, restore to "active" if unbanning
    const newStatus = banned ? "cancelled" : "active";

    await prisma.subscription.upsert({
      where: { userId },
      create: {
        userId,
        plan: "free",
        status: newStatus,
      },
      update: {
        status: newStatus,
      },
    });

    // Create audit log
    await prisma.adminAuditLog.create({
      data: {
        adminId: session.user.id,
        action: banned ? "user.banned" : "user.unbanned",
        targetType: "user",
        targetId: userId,
        before: JSON.stringify({ status: currentStatus }),
        after: JSON.stringify({ status: newStatus, reason: reason ?? null }),
      },
    });

    // Revoke all active sessions if banning
    if (banned) {
      await prisma.session.deleteMany({
        where: { userId },
      });
    }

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
      banned,
      message: `User ${user.name ?? user.email ?? userId} ${banned ? "banned" : "unbanned"} successfully`,
    });
  } catch (error) {
    console.error("[admin/users/ban] Error:", error);
    return NextResponse.json(
      { error: "Failed to update user ban status" },
      { status: 500 }
    );
  }
}
