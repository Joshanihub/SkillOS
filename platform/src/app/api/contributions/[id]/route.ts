import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Withdraws an owner's pending contribution without deleting its review history. */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required", code: "AUTH_REQUIRED" }, { status: 401 });

  const { id } = await context.params;
  const contribution = await prisma.contribution.findFirst({ where: { id, userId: session.user.id } });
  if (!contribution) return NextResponse.json({ error: "Contribution not found", code: "NOT_FOUND" }, { status: 404 });
  if (!["pending", "changes_requested"].includes(contribution.status)) {
    return NextResponse.json({ error: "Only pending contributions can be withdrawn", code: "CONTRIBUTION_NOT_WITHDRAWABLE" }, { status: 409 });
  }

  const withdrawn = await prisma.contribution.update({
    where: { id },
    data: { status: "withdrawn", reviewNotes: "Withdrawn by contributor." },
  });
  await prisma.adminAuditLog.create({
    data: {
      adminId: session.user.id,
      action: "contribution.withdrawn",
      targetType: "contribution",
      targetId: id,
      before: JSON.stringify({ status: contribution.status }),
      after: JSON.stringify({ status: withdrawn.status }),
      ipAddress: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip"),
    },
  });

  return NextResponse.json({ withdrawn: true, contribution: withdrawn });
}