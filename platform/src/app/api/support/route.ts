import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendNewTicketNotificationEmail } from "@/lib/email";
import { checkRateLimit, createRateLimitExceededResponse } from "@/lib/rate-limit";
import { hasOperationalAdminCapability } from "@/lib/platform-authorization";

const createTicketSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Invalid email address"),
  category: z.enum(["general", "bug", "billing", "enterprise", "feature", "security"]).default("general"),
  subject: z.string().trim().min(3, "Subject must be at least 3 characters").max(200),
  message: z.string().trim().min(10, "Message must be at least 10 characters").max(5000),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  pageUrl: z.string().trim().optional(),
  hp: z.string().optional(), // Honeypot field for bot mitigation
});

function generateTicketNumber(): string {
  const timestamp = Date.now().toString(36).toUpperCase().slice(-4);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `TCK-${timestamp}-${rand}`;
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown-ip";
    const rateLimit = checkRateLimit(`support:ticket:${ip}`, { limit: 5, windowMs: 60 * 1000 });
    if (!rateLimit.success) {
      return createRateLimitExceededResponse(rateLimit);
    }

    const session = await auth();
    const body = await req.json();

    // Check honeypot field
    if (body.hp && String(body.hp).trim() !== "") {
      return NextResponse.json({ success: true, message: "Ticket received" }, { status: 201 });
    }

    const parseResult = createTicketSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parseResult.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { name, email, category, subject, message, priority } = parseResult.data;

    const ticket = await prisma.supportTicket.create({
      data: {
        ticketNumber: generateTicketNumber(),
        name,
        email,
        category,
        subject,
        message,
        priority,
        status: "open",
        userId: session?.user?.id ?? null,
      },
    });

    // Async transactional notification dispatch (non-blocking)
    const adminEmail = process.env.SUPPORT_ADMIN_EMAIL || "support@founderskillos.xyz";
    void sendNewTicketNotificationEmail({
      toEmail: adminEmail,
      ticketId: ticket.id,
      ticketSubject: ticket.subject,
      userName: ticket.name,
      priority: ticket.priority,
      category: ticket.category,
      messageSnippet: ticket.message.slice(0, 300),
    });

    return NextResponse.json({ success: true, ticket }, { status: 201 });
  } catch (error) {
    console.error("[Support API POST] Error:", error);
    return NextResponse.json({ error: "Failed to create support ticket" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || undefined;
    const category = searchParams.get("category") || undefined;
    const query = searchParams.get("q")?.trim().toLowerCase() || "";

    const isAdmin = await hasOperationalAdminCapability(session.user.id, "support.manage");

    // Regular users can only view their own tickets
    const whereClause: Record<string, unknown> = {};

    if (!isAdmin) {
      whereClause.userId = session.user.id;
    }

    if (status && status !== "all") {
      whereClause.status = status;
    }

    if (category && category !== "all") {
      whereClause.category = category;
    }

    if (query) {
      whereClause.OR = [
        { subject: { contains: query, mode: "insensitive" } },
        { ticketNumber: { contains: query, mode: "insensitive" } },
        { email: { contains: query, mode: "insensitive" } },
      ];
    }

    const tickets = await prisma.supportTicket.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
      include: {
        responses: {
          orderBy: { createdAt: "asc" },
        },
      },
      take: 100,
    });

    return NextResponse.json({ tickets });
  } catch (error) {
    console.error("[Support API GET] Error:", error);
    return NextResponse.json({ error: "Failed to fetch support tickets" }, { status: 500 });
  }
}
