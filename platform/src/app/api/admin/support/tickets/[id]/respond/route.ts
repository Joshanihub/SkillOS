/**
 * POST /api/admin/support/tickets/[id]/respond
 * Admin submits a response to a support ticket.
 * Creates SupportTicketResponse and optionally updates ticket status.
 * Admin-only.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendTicketResponseNotificationEmail } from "@/lib/email";
import { hasOperationalAdminCapability } from "@/lib/platform-authorization";

const respondSchema = z.object({
  message: z.string().trim().min(2, "Response message must not be empty").max(5000),
  updateStatus: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
});

export async function POST(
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

  const parseResult = respondSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parseResult.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const { message, updateStatus } = parseResult.data;

  try {
    const ticket = await prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        ticketNumber: true,
        subject: true,
        email: true,
        name: true,
        status: true,
      },
    });

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    // Create response
    const response = await prisma.supportTicketResponse.create({
      data: {
        ticketId,
        authorId: session.user.id,
        authorRole: "admin",
        authorName: session.user.name || "SkillOS Support",
        message,
      },
    });

    // Update ticket status if provided
    if (updateStatus) {
      await prisma.supportTicket.update({
        where: { id: ticketId },
        data: { status: updateStatus },
      });
    }

    // Create audit log
    await prisma.adminAuditLog.create({
      data: {
        adminId: session.user.id,
        action: "support_ticket.responded",
        targetType: "support_ticket",
        targetId: ticketId,
        before: JSON.stringify({ status: ticket.status }),
        after: JSON.stringify({ 
          status: updateStatus ?? ticket.status,
          responseAdded: true 
        }),
      },
    });

    // Send email notification to user (non-blocking)
    void sendTicketResponseNotificationEmail({
      toEmail: ticket.email,
      recipientName: ticket.name,
      ticketId: ticket.ticketNumber,
      ticketSubject: ticket.subject,
      responderName: session.user.name || "SkillOS Support",
      responderRole: "Support Staff",
      messageSnippet: message.slice(0, 300),
    }).catch((err) => {
      console.error("[admin/support/respond] Email notification failed:", err);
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
      response,
      message: "Response sent successfully",
    });
  } catch (error) {
    console.error("[admin/support/respond] Error:", error);
    return NextResponse.json(
      { error: "Failed to send response" },
      { status: 500 }
    );
  }
}
