/**
 * PATCH /api/admin/support/tickets/[id]/status
 * Update a support ticket's status, priority, or admin notes.
 * Admin-only. Creates AdminAuditLog entry.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasOperationalAdminCapability } from "@/lib/platform-authorization";

const updateSchema = z.object({
  status: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  adminNotes: z.string().max(2000).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id || !(await hasOperationalAdminCapability(session.user.id, "support.manage"))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id: ticketId } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = updateSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parseResult.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const updates = parseResult.data;

  try {
    // Get current ticket state
    const ticket = await prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        ticketNumber: true,
        status: true,
        priority: true,
        adminNotes: true,
      },
    });

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    // Update ticket
    const updated = await prisma.supportTicket.update({
      where: { id: ticketId },
      data: updates,
    });

    // Create audit log
    await prisma.adminAuditLog.create({
      data: {
        adminId: session.user.id,
        action: "support_ticket.updated",
        targetType: "support_ticket",
        targetId: ticketId,
        before: JSON.stringify({
          status: ticket.status,
          priority: ticket.priority,
          adminNotes: ticket.adminNotes,
        }),
        after: JSON.stringify(updates),
      },
    });

    // Invalidate caches
    try {
      const { revalidatePath } = await import("next/cache");
      revalidatePath("/admin/support");
    } catch {
      // Cache revalidation error should not block response
    }

    return NextResponse.json({
      success: true,
      ticket: updated,
      message: "Ticket updated successfully",
    });
  } catch (error) {
    console.error("[admin/support/status] Error:", error);
    return NextResponse.json(
      { error: "Failed to update ticket" },
      { status: 500 }
    );
  }
}
