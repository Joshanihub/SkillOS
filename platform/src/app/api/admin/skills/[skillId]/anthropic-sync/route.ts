import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { syncSkillToAnthropic } from "@/lib/anthropic-skills";

export const dynamic = "force-dynamic";

/**
 * Explicitly syncs an already stable Skill to Anthropic's beta Skills API.
 * Failure mode: external sync status is returned; SkillOS Labs Inc publication is never changed here.
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ skillId: string }> }): Promise<NextResponse> {
  let session: { user?: { id?: string; role?: string | null } } | null = null;
  try { session = await auth(); } catch { session = null; }
  if (!session?.user?.id || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Admin access required.", code: "ADMIN_REQUIRED" }, { status: 403 });
  }
  const { skillId } = await params;
  try {
    const skill = await prisma.skill.findUnique({ where: { id: skillId }, select: { id: true, skillName: true, displayName: true, domain: true, content: true, status: true, anthropicSkillId: true } });
    if (!skill) return NextResponse.json({ error: "Skill not found.", code: "NOT_FOUND" }, { status: 404 });
    if (skill.status !== "stable") return NextResponse.json({ error: "Only stable Skills may be synced to Anthropic.", code: "SKILL_NOT_PUBLISHED" }, { status: 409 });
    if (skill.anthropicSkillId) return NextResponse.json({ sync: { status: "already_synced", anthropicSkillId: skill.anthropicSkillId }, platformPublication: "unchanged" });

    const sync = await syncSkillToAnthropic(skill);
    if (sync.status !== "synced" || !sync.anthropicSkillId) {
      return NextResponse.json({ sync, platformPublication: "unchanged" }, { status: sync.status === "failed" ? 502 : 503 });
    }
    await prisma.skill.update({ where: { id: skill.id }, data: { anthropicSkillId: sync.anthropicSkillId, anthropicSkillSyncedAt: new Date() } });
    return NextResponse.json({ sync, platformPublication: "unchanged" }, { status: 201 });
  } catch (error) {
    const code = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" ? "ANTHROPIC_SKILL_ID_CONFLICT" : "ANTHROPIC_SYNC_UNAVAILABLE";
    console.error("[anthropic-skill-sync] unavailable", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Anthropic sync could not be recorded. Check external sync state before retrying.", code }, { status: 503 });
  }
}
