import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma, SupportTicketRecord, SupportTicketResponseRecord } from "@/lib/prisma";
import { AdminSupportClient } from "./AdminSupportClient";
import { hasOperationalAdminCapability } from "@/lib/platform-authorization";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Support Triage — Admin — SkillOS Labs Inc",
};

export default async function AdminSupportPage() {
  const session = await auth();
  if (!session?.user?.id || !(await hasOperationalAdminCapability(session.user.id, "support.manage"))) {
    redirect("/dashboard");
  }

  const dbTickets = await prisma.supportTicket.findMany({
    include: {
      responses: {
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const serializedTickets = dbTickets.map((t: SupportTicketRecord) => ({
    id: t.id,
    ticketNumber: t.ticketNumber,
    name: t.name,
    email: t.email,
    category: t.category,
    subject: t.subject,
    message: t.message,
    priority: t.priority,
    status: t.status,
    adminNotes: t.adminNotes,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    responses: (t.responses || []).map((r: SupportTicketResponseRecord) => ({
      id: r.id,
      authorRole: r.authorRole,
      authorName: r.authorName,
      message: r.message,
      createdAt: r.createdAt.toISOString(),
    })),
  }));

  return <AdminSupportClient initialTickets={serializedTickets} />;
}
