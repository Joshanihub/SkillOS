/**
 * POST /api/admin/skills/access-level
 * Updates a skill's accessLevel in the DB.
 * Called from the admin/skills page select dropdown via HTML form.
 * Admin-only. Creates AdminAuditLog entry.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSkill, invalidateSkillCache } from "@/lib/skill-reader";
import { invalidateAdminOverviewStats } from "@/lib/aggregated-stats";

const VALID_ACCESS_LEVELS = ["ordinary", "premium", "enterprise_only"] as const;
type AccessLevel = (typeof VALID_ACCESS_LEVELS)[number];

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const contentType = req.headers.get("content-type") ?? "";

  let skillName: string;
  let accessLevel: AccessLevel;
  let featureFlag: boolean | undefined;

  if (contentType.includes("application/json")) {
    const body = await req.json() as { skillName?: string; accessLevel?: string; featureFlag?: boolean };
    skillName   = body.skillName ?? "";
    accessLevel = (body.accessLevel ?? "ordinary") as AccessLevel;
    featureFlag = body.featureFlag;
  } else {
    const form  = await req.formData();
    skillName   = (form.get("skillName") as string) ?? "";
    accessLevel = (form.get("accessLevel") as AccessLevel) ?? "ordinary";
    const submittedFeatureFlags = form.getAll("featureFlag");
    featureFlag = submittedFeatureFlags.length > 0 ? submittedFeatureFlags.includes("true") : undefined;
  }

  if (!skillName) {
    return contentType.includes("application/json")
      ? NextResponse.json({ error: "skillName is required" }, { status: 400 })
      : NextResponse.redirect(new URL("/admin/skills?error=missing-name", req.url));
  }

  if (!VALID_ACCESS_LEVELS.includes(accessLevel)) {
    return contentType.includes("application/json")
      ? NextResponse.json({ error: `Invalid accessLevel. Must be: ${VALID_ACCESS_LEVELS.join(", ")}` }, { status: 400 })
      : NextResponse.redirect(new URL("/admin/skills?error=invalid-level", req.url));
  }

  const normalized = skillName.replace(/-/g, "_");
  const hyphenated = skillName.replace(/_/g, "-");

  // Find the skill in DB
  let existing = await prisma.skill.findFirst({
    where: {
      OR: [{ skillName }, { skillName: normalized }, { skillName: hyphenated }],
    },
  });

  const updateData: { accessLevel: string; featureFlag?: boolean } = { accessLevel };
  if (featureFlag !== undefined) updateData.featureFlag = featureFlag;

  let updated: { featureFlag: boolean };
  if (existing) {
    await prisma.skill.updateMany({
      where: {
        OR: [{ skillName }, { skillName: normalized }, { skillName: hyphenated }],
      },
      data: updateData,
    });
    updated = { featureFlag: featureFlag ?? existing.featureFlag };
  } else {
    // Create new skill record if it was only in registry filesystem
    const regSkill = await getSkill(skillName).catch(() => null);
    updated = await prisma.skill.create({
      data: {
        skillName,
        displayName: regSkill?.displayName ?? skillName.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        tier: regSkill?.tier ?? 1,
        domain: regSkill?.domain ?? "general",
        version: regSkill?.version ?? "1.0.0",
        filePath: regSkill?.filePath ?? `registry/tier-1/${skillName}.md`,
        content: regSkill?.content ?? "",
        accessLevel,
        featureFlag: featureFlag ?? true,
      },
    });
  }

  // Audit log
  await prisma.adminAuditLog.create({
    data: {
      adminId:    session.user.id,
      action:     "skill.access_level_changed",
      targetType: "skill",
      targetId:   skillName,
      before:     JSON.stringify({ accessLevel: existing?.accessLevel ?? "ordinary", featureFlag: existing?.featureFlag ?? true }),
      after:      JSON.stringify({ accessLevel, featureFlag: updated.featureFlag }),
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

  return NextResponse.json({ success: true, skillName, accessLevel, featureFlag: updated.featureFlag });
}

export async function PATCH(req: NextRequest) {
  return POST(req);
}
