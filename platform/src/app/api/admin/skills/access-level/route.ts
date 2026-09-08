/**
 * POST /api/admin/skills/access-level
 * Updates a skill's accessLevel in the DB.
 * Called from the admin/skills page select dropdown via HTML form.
 * Admin-only. Creates AdminAuditLog entry.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const VALID_ACCESS_LEVELS = ["ordinary", "premium", "enterprise_only"] as const;
type AccessLevel = (typeof VALID_ACCESS_LEVELS)[number];

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "admin") {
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

  // Find the skill in DB
  const existing = await prisma.skill.findUnique({ where: { skillName } });
  if (!existing) {
    return contentType.includes("application/json")
      ? NextResponse.json({ error: "Skill not found in DB. Run db:seed first." }, { status: 404 })
      : NextResponse.redirect(new URL("/admin/skills?error=notfound", req.url));
  }

  const updateData: { accessLevel: string; featureFlag?: boolean } = { accessLevel };
  if (featureFlag !== undefined) updateData.featureFlag = featureFlag;

  const updated = await prisma.skill.update({
    where: { skillName },
    data:  updateData,
  });

  // Audit log
  await prisma.adminAuditLog.create({
    data: {
      adminId:    session.user.id,
      action:     "skill.access_level_changed",
      targetType: "skill",
      targetId:   skillName,
      before:     JSON.stringify({ accessLevel: existing.accessLevel, featureFlag: existing.featureFlag }),
      after:      JSON.stringify({ accessLevel, featureFlag: updated.featureFlag }),
    },
  });

  if (!contentType.includes("application/json")) {
    return NextResponse.redirect(new URL("/admin/skills", req.url));
  }

  return NextResponse.json({ success: true, skillName, accessLevel, featureFlag: updated.featureFlag });
}

export async function PATCH(req: NextRequest) {
  return POST(req);
}
