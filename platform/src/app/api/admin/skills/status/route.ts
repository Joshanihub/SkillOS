/**
 * POST /api/admin/skills/status
 * Updates a skill's status in the DB.
 * Called from the admin/skills page select dropdown via HTML form.
 * Admin-only. Creates AdminAuditLog entry.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSkill, invalidateSkillCache } from "@/lib/skill-reader";
import { invalidateAdminOverviewStats } from "@/lib/aggregated-stats";

const VALID_STATUSES = ["experimental", "stable", "deprecated"] as const;
type SkillStatus = (typeof VALID_STATUSES)[number];

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const contentType = req.headers.get("content-type") ?? "";

  let skillName: string;
  let status: SkillStatus;

  if (contentType.includes("application/json")) {
    const body = await req.json() as { skillName?: string; status?: string };
    skillName = body.skillName ?? "";
    status = (body.status ?? "experimental") as SkillStatus;
  } else {
    const form = await req.formData();
    skillName = (form.get("skillName") as string) ?? "";
    status = (form.get("status") as SkillStatus) ?? "experimental";
  }

  if (!skillName) {
    return contentType.includes("application/json")
      ? NextResponse.json({ error: "skillName is required" }, { status: 400 })
      : NextResponse.redirect(new URL("/admin/skills?error=missing-name", req.url));
  }

  if (!VALID_STATUSES.includes(status)) {
    return contentType.includes("application/json")
      ? NextResponse.json({ error: `Invalid status. Must be: ${VALID_STATUSES.join(", ")}` }, { status: 400 })
      : NextResponse.redirect(new URL("/admin/skills?error=invalid-status", req.url));
  }

  const normalized = skillName.replace(/-/g, "_");
  const hyphenated = skillName.replace(/_/g, "-");

  // Find the skill in DB
  let existing = await prisma.skill.findFirst({
    where: {
      OR: [{ skillName }, { skillName: normalized }, { skillName: hyphenated }],
    },
  });

  if (existing) {
    await prisma.skill.updateMany({
      where: {
        OR: [{ skillName }, { skillName: normalized }, { skillName: hyphenated }],
      },
      data: { status },
    });
  } else {
    // Create new skill record if it was only in registry filesystem
    const regSkill = await getSkill(skillName).catch(() => null);
    await prisma.skill.create({
      data: {
        skillName,
        displayName: regSkill?.displayName ?? skillName.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        tier: regSkill?.tier ?? 1,
        domain: regSkill?.domain ?? "general",
        version: regSkill?.version ?? "1.0.0",
        filePath: regSkill?.filePath ?? `registry/tier-1/${skillName}.md`,
        content: regSkill?.content ?? "",
        status,
      },
    });
  }

  // Audit log
  await prisma.adminAuditLog.create({
    data: {
      adminId: session.user.id,
      action: "skill.status_changed",
      targetType: "skill",
      targetId: skillName,
      before: JSON.stringify({ status: existing?.status ?? "experimental" }),
      after: JSON.stringify({ status }),
    },
  });

  // Invalidate in-memory cache, admin overview cache, and Next.js ISR/SSR routes
  invalidateSkillCache();
  void invalidateAdminOverviewStats().catch(() => null);
  try {
    const { revalidatePath } = await import("next/cache");
    revalidatePath("/admin");
    revalidatePath("/admin/skills");
    revalidatePath("/skills");
    revalidatePath(`/skills/${skillName}`);
    revalidatePath(`/skills/${normalized}`);
    revalidatePath(`/skills/${hyphenated}`);
    revalidatePath("/marketplace");
    revalidatePath("/dashboard");
    revalidatePath("/");
  } catch {
    // Cache revalidation error should not block response
  }

  if (!contentType.includes("application/json")) {
    return NextResponse.redirect(new URL("/admin/skills?updated=" + encodeURIComponent(skillName), req.url), 303);
  }

  return NextResponse.json({ success: true, skillName, status });
}

export async function PATCH(req: NextRequest) {
  return POST(req);
}
