/**
 * POST /api/admin/skills/visibility
 * Toggle skill featureFlag (visibility) independently of access level.
 * Admin-only. Creates AdminAuditLog entry.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSkill, invalidateSkillCache } from "@/lib/skill-reader";
import { invalidateAdminOverviewStats } from "@/lib/aggregated-stats";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  let body: { skillName?: string; visible?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { skillName, visible } = body;

  if (!skillName) {
    return NextResponse.json({ error: "skillName is required" }, { status: 400 });
  }

  if (typeof visible !== "boolean") {
    return NextResponse.json({ error: "visible must be a boolean" }, { status: 400 });
  }

  const normalized = skillName.replace(/-/g, "_");
  const hyphenated = skillName.replace(/_/g, "-");

  try {
    // Find the skill in DB
    let existing = await prisma.skill.findFirst({
      where: {
        OR: [{ skillName }, { skillName: normalized }, { skillName: hyphenated }],
      },
    });

    if (existing) {
      // Update existing skill
      await prisma.skill.updateMany({
        where: {
          OR: [{ skillName }, { skillName: normalized }, { skillName: hyphenated }],
        },
        data: { featureFlag: visible },
      });
    } else {
      // Create new skill record if it was only in registry filesystem
      const regSkill = await getSkill(skillName).catch(() => null);
      existing = await prisma.skill.create({
        data: {
          skillName,
          displayName: regSkill?.displayName ?? skillName.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
          tier: regSkill?.tier ?? 1,
          domain: regSkill?.domain ?? "general",
          version: regSkill?.version ?? "1.0.0",
          filePath: regSkill?.filePath ?? `registry/tier-1/${skillName}.md`,
          content: regSkill?.content ?? "",
          accessLevel: regSkill?.accessLevel ?? "ordinary",
          featureFlag: visible,
        },
      });
    }

    // Audit log
    await prisma.adminAuditLog.create({
      data: {
        adminId: session.user.id,
        action: "skill.visibility_changed",
        targetType: "skill",
        targetId: skillName,
        before: JSON.stringify({ featureFlag: existing.featureFlag }),
        after: JSON.stringify({ featureFlag: visible }),
      },
    });

    // Invalidate caches
    invalidateSkillCache();
    void invalidateAdminOverviewStats().catch(() => null);
    try {
      const { revalidatePath } = await import("next/cache");
      revalidatePath("/admin");
      revalidatePath("/admin/skills");
      revalidatePath("/skills");
      revalidatePath(`/skills/${skillName}`);
      revalidatePath("/marketplace");
      revalidatePath("/dashboard");
      revalidatePath("/");
    } catch {
      // Cache revalidation error should not block response
    }

    return NextResponse.json({
      success: true,
      skillName,
      visible,
      message: `Skill ${skillName} is now ${visible ? "visible" : "hidden"}`,
    });
  } catch (error) {
    console.error("[admin/skills/visibility] Error:", error);
    return NextResponse.json(
      { error: "Failed to update skill visibility" },
      { status: 500 }
    );
  }
}
