/**
 * POST /api/admin/skills/approve
 * Approve or reject a skill contribution.
 * Updates Contribution.status and creates AdminAuditLog entry.
 * Admin-only.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const VALID_STATUSES = ["approved", "rejected", "changes_requested"] as const;
type ContributionStatus = (typeof VALID_STATUSES)[number];

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  let body: { 
    contributionId?: string; 
    status?: string;
    reviewNotes?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { contributionId, status, reviewNotes } = body;

  if (!contributionId) {
    return NextResponse.json({ error: "contributionId is required" }, { status: 400 });
  }

  if (!status || !VALID_STATUSES.includes(status as ContributionStatus)) {
    return NextResponse.json(
      { error: `Invalid status. Must be: ${VALID_STATUSES.join(", ")}` },
      { status: 400 }
    );
  }

  try {
    // Get current contribution state
    const contribution = await prisma.contribution.findUnique({
      where: { id: contributionId },
      select: { 
        id: true, 
        skillName: true, 
        status: true,
        userId: true,
        type: true,
      },
    });

    if (!contribution) {
      return NextResponse.json({ error: "Contribution not found" }, { status: 404 });
    }

    // Update contribution
    await prisma.contribution.update({
      where: { id: contributionId },
      data: {
        status: status as ContributionStatus,
        reviewNotes: reviewNotes ?? null,
        reviewedBy: session.user.id,
        updatedAt: new Date(),
      },
    });

    // Create audit log
    await prisma.adminAuditLog.create({
      data: {
        adminId: session.user.id,
        action: "contribution.review_completed",
        targetType: "contribution",
        targetId: contributionId,
        before: JSON.stringify({ status: contribution.status }),
        after: JSON.stringify({ 
          status, 
          reviewedBy: session.user.id,
          reviewNotes: reviewNotes ?? null 
        }),
      },
    });

    // If approved, update or create the skill in the database
    if (status === "approved" && contribution.skillName) {
      const existingSkill = await prisma.skill.findFirst({
        where: {
          OR: [
            { skillName: contribution.skillName },
            { skillName: contribution.skillName.replace(/-/g, "_") },
            { skillName: contribution.skillName.replace(/_/g, "-") },
          ],
        },
      });

      if (existingSkill) {
        // Update existing skill (mark as updated from contribution)
        await prisma.skill.update({
          where: { id: existingSkill.id },
          data: {
            updatedAt: new Date(),
          },
        });
      }
      // Note: Actual skill content publishing would happen through a separate deployment process
    }

    // Invalidate relevant caches
    try {
      const { revalidatePath } = await import("next/cache");
      revalidatePath("/admin");
      revalidatePath("/admin/review");
      revalidatePath("/admin/skills");
    } catch {
      // Cache revalidation error should not block response
    }

    return NextResponse.json({
      success: true,
      contributionId,
      status,
      skillName: contribution.skillName,
      message: `Contribution ${status}`,
    });
  } catch (error) {
    console.error("[admin/skills/approve] Error:", error);
    return NextResponse.json(
      { error: "Failed to review contribution" },
      { status: 500 }
    );
  }
}
