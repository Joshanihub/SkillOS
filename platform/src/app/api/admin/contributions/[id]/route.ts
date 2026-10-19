/**
 * PATCH /api/admin/contributions/[id]
 * Approve, reject, or request changes on a Contribution.
 * Also supports POST (from HTML forms which can't send PATCH).
 * Admin-only. Creates AdminAuditLog entry on every action.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import {
  sendContributionApprovedEmail,
  sendContributionRejectedEmail,
} from "@/lib/email";

const VALID_ACTIONS = ["approve", "reject", "changes_requested"] as const;
type Action = (typeof VALID_ACTIONS)[number];

const ACTION_STATUS: Record<Action, string> = {
  approve:            "approved",
  reject:             "rejected",
  changes_requested:  "changes_requested",
};

async function handleAction(req: NextRequest, id: string) {
  const session = await auth();
  if (!session?.user?.id || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  let action: Action;
  let reviewNotes: string | undefined;

  const contentType = req.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const body = await req.json() as { action?: string; review_notes?: string };
    action = body.action as Action;
    reviewNotes = body.review_notes;
  } else {
    // HTML form POST
    const form = await req.formData();
    action = (form.get("action") as Action) ?? "reject";
    reviewNotes = (form.get("review_notes") as string) ?? undefined;
  }

  if (!VALID_ACTIONS.includes(action)) {
    return NextResponse.json({ error: `Invalid action. Must be one of: ${VALID_ACTIONS.join(", ")}` }, { status: 400 });
  }

  const contribution = await prisma.contribution.findUnique({ where: { id } });
  if (!contribution) {
    return NextResponse.json({ error: "Contribution not found" }, { status: 404 });
  }

  const prevStatus = contribution.status;
  const newStatus  = ACTION_STATUS[action];

  const updated = await prisma.contribution.update({
    where: { id },
    data:  {
      status:     newStatus,
      reviewNotes: reviewNotes ?? undefined,
      reviewedBy: session.user.id,
      updatedAt:  new Date(),
    },
  });

  // Audit log
  await prisma.adminAuditLog.create({
    data: {
      adminId:    session.user.id,
      action:     `contribution.${action}`,
      targetType: "contribution",
      targetId:   id,
      before:     JSON.stringify({ status: prevStatus }),
      after:      JSON.stringify({ status: newStatus, reviewNotes }),
    },
  });

  // When approved, update the live skill record content so changes take immediate effect
  if (action === "approve" && contribution.sourceContent) {
    const normalized = contribution.skillName.replace(/-/g, "_");
    const hyphenated = contribution.skillName.replace(/_/g, "-");
    await prisma.skill.updateMany({
      where: {
        OR: [
          { skillName: contribution.skillName },
          { skillName: normalized },
          { skillName: hyphenated },
        ],
      },
      data: {
        content: contribution.sourceContent,
        status: "stable",
      },
    }).catch((err) => {
      console.warn(`[Contributions] Failed to update live skill content on approve ${id}:`, err);
    });

    try {
      const { invalidateSkillCache } = await import("@/lib/skill-reader");
      invalidateSkillCache();
    } catch {}
  }

  try {
    const { revalidatePath } = await import("next/cache");
    revalidatePath("/admin/review");
    revalidatePath("/admin/skills");
    revalidatePath("/skills");
    revalidatePath("/marketplace");
  } catch {}

  // Notify contributor — fire-and-forget; a transient email failure must not
  // interrupt the admin review workflow or roll back the status change.
  if (action === "approve" || action === "reject") {
    const contributor = await prisma.user.findUnique({
      where: { id: contribution.userId },
      select: { email: true, name: true },
    });
    if (contributor) {
      if (action === "approve") {
        sendContributionApprovedEmail(
          { email: contributor.email, name: contributor.name },
          contribution.skillName,
        ).catch((err) =>
          process.stderr.write(`[Contributions] Email error on approve ${id}: ${err}\n`)
        );
      } else {
        sendContributionRejectedEmail(
          { email: contributor.email, name: contributor.name },
          contribution.skillName,
          reviewNotes,
        ).catch((err) =>
          process.stderr.write(`[Contributions] Email error on reject ${id}: ${err}\n`)
        );
      }
    }
  }

  // If HTML form, redirect back to review queue
  if (!contentType.includes("application/json")) {
    return NextResponse.redirect(new URL("/admin/review", req.url));
  }

  return NextResponse.json({ success: true, id, status: newStatus, contribution: updated });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleAction(req, id);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleAction(req, id);
}
