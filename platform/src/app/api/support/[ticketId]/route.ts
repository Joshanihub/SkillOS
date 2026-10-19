import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendTicketResponseNotificationEmail } from "@/lib/email";
import { hasOperationalAdminCapability } from "@/lib/platform-authorization";

const updateTicketSchema = z.object({
  status: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  adminNotes: z.string().max(2000).optional(),
});

const createResponseSchema = z.object({
  message: z.string().trim().min(2, "Response message must not be empty").max(5000),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { ticketId } = await params;

    const ticket = await prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        responses: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    const isAdmin = await hasOperationalAdminCapability(session.user.id, "support.manage");
    if (!isAdmin && ticket.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json({ ticket });
  } catch (error) {
    console.error("[Support API GET by ID] Error:", error);
    return NextResponse.json({ error: "Failed to fetch ticket" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Status and adminNotes changes are restricted to admins
    if (!(await hasOperationalAdminCapability(session.user.id, "support.manage"))) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }

    const { ticketId } = await params;
    const body = await req.json();
    const parseResult = updateTicketSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parseResult.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const ticket = await prisma.supportTicket.update({
      where: { id: ticketId },
      data: parseResult.data,
    });

    return NextResponse.json({ success: true, ticket });
  } catch (error) {
    console.error("[Support API PATCH] Error:", error);
    return NextResponse.json({ error: "Failed to update ticket" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { ticketId } = await params;
    const ticket = await prisma.supportTicket.findUnique({
      where: { id: ticketId },
    });

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    const isAdmin = await hasOperationalAdminCapability(session.user.id, "support.manage");
    if (!isAdmin && ticket.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const parseResult = createResponseSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parseResult.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const response = await prisma.supportTicketResponse.create({
      data: {
        ticketId,
        authorId: session.user.id,
        authorRole: isAdmin ? "admin" : "user",
        authorName: session.user.name || (isAdmin ? "SkillOS Support" : "User"),
        message: parseResult.data.message,
      },
    });

    // Async transactional notification dispatch (non-blocking)
    const targetEmail = isAdmin ? ticket.email : (process.env.SUPPORT_ADMIN_EMAIL || "support@founderskillos.xyz");
    const recipientName = isAdmin ? ticket.name : "SkillOS Support Team";
    void sendTicketResponseNotificationEmail({
      toEmail: targetEmail,
      recipientName,
      ticketId,
      ticketSubject: ticket.subject,
      responderName: session.user.name || (isAdmin ? "SkillOS Support" : "Customer"),
      responderRole: isAdmin ? "Support Staff" : "Customer",
      messageSnippet: parseResult.data.message.slice(0, 300),
    });

    // If user replies and ticket was resolved, mark it in_progress again
    if (!isAdmin && (ticket.status === "resolved" || ticket.status === "closed")) {
      await prisma.supportTicket.update({
        where: { id: ticketId },
        data: { status: "in_progress" },
      });
    }

    return NextResponse.json({ success: true, response }, { status: 201 });
  } catch (error) {
    console.error("[Support API POST Response] Error:", error);
    return NextResponse.json({ error: "Failed to submit response" }, { status: 500 });
  }
}
