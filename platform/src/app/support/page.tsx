import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { prisma, SupportTicketRecord, SupportTicketResponseRecord } from "@/lib/prisma";
import { SupportClient } from "./SupportClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Support & Help Center — SkillOS Labs Inc",
  description: "Help with SkillOS integrations, skill authoring, MCP configuration, and current enterprise service availability.",
};

export default async function SupportPage() {
  const session = await auth();

  let initialTickets: Array<{
    id: string;
    ticketNumber: string;
    subject: string;
    message: string;
    category: string;
    priority: string;
    status: string;
    createdAt: string;
    responses: Array<{
      id: string;
      authorRole: string;
      authorName: string;
      message: string;
      createdAt: string;
    }>;
  }> = [];

  if (session?.user?.id) {
    const dbTickets = await prisma.supportTicket.findMany({
      where: { userId: session.user.id },
      include: {
        responses: {
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    initialTickets = dbTickets.map((t: SupportTicketRecord) => ({
      id: t.id,
      ticketNumber: t.ticketNumber,
      subject: t.subject,
      message: t.message,
      category: t.category,
      priority: t.priority,
      status: t.status,
      createdAt: t.createdAt.toISOString(),
      responses: (t.responses || []).map((r: SupportTicketResponseRecord) => ({
        id: r.id,
        authorRole: r.authorRole,
        authorName: r.authorName,
        message: r.message,
        createdAt: r.createdAt.toISOString(),
      })),
    }));
  }

  const userSession = session?.user
    ? {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
      }
    : null;

  return <SupportClient userSession={userSession} initialTickets={initialTickets} />;
}
