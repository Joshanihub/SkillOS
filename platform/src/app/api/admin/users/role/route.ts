/**
 * POST /api/admin/users/role
 * Admin override to change a user's role (user ↔ admin).
 * Admin-only. Creates AdminAuditLog entry.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const VALID_ROLES = ["user", "admin"] as const;
type Role = (typeof VALID_ROLES)[number];

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  let body: { userId?: string; role?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { userId, role } = body;

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  if (!role || !VALID_ROLES.includes(role as Role)) {
    return NextResponse.json(
      { error: `Invalid role. Must be: ${VALID_ROLES.join(", ")}` },
      { status: 400 }
    );
  }

  // Prevent admin from demoting themselves
  if (userId === session.user.id && role === "user") {
    return NextResponse.json(
      { error: "Cannot demote yourself from admin" },
      { status: 400 }
    );
  }

  try {
    // Get current user state
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Update role
    await prisma.user.update({
      where: { id: userId },
      data: { role: role as Role },
    });

    // Create audit log
    await prisma.adminAuditLog.create({
      data: {
        adminId: session.user.id,
        action: "user.role_changed",
        targetType: "user",
        targetId: userId,
        before: JSON.stringify({ role: user.role }),
        after: JSON.stringify({ role }),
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
      role,
      message: `User ${user.name ?? user.email ?? userId} role changed to ${role}`,
    });
  } catch (error) {
    console.error("[admin/users/role] Error changing role:", error);
    return NextResponse.json(
      { error: "Failed to change user role" },
      { status: 500 }
    );
  }
}
