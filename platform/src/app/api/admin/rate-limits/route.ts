/**
 * POST /api/admin/rate-limits
 * Updates a RateLimitPolicy row (from HTML form or JSON).
 * Admin-only. Creates AdminAuditLog entry on every change.
 * Redirects back to /admin/rate-limits after HTML form submission.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const contentType = req.headers.get("content-type") ?? "";

  let id: string;
  let dailyQuota: number;
  let pooled: boolean;
  let plan: string;
  let skillAccessLevel: string;

  if (contentType.includes("application/json")) {
    const body = await req.json() as { id: string; dailyQuota: number; pooled?: boolean; plan?: string; skillAccessLevel?: string };
    id              = body.id;
    dailyQuota      = Number(body.dailyQuota);
    pooled          = body.pooled ?? false;
    plan            = body.plan ?? "";
    skillAccessLevel = body.skillAccessLevel ?? "";
  } else {
    const form  = await req.formData();
    id          = (form.get("id") as string) ?? "";
    dailyQuota  = Number(form.get("dailyQuota") ?? "50");
    pooled      = form.get("pooled") === "on";
    plan        = (form.get("plan") as string) ?? "";
    skillAccessLevel = (form.get("skillAccessLevel") as string) ?? "";
  }

  if (!id || !Number.isInteger(dailyQuota) || dailyQuota < -1 || dailyQuota > 1_000_000) {
    if (contentType.includes("application/json")) {
      return NextResponse.json({ error: "id and an integer dailyQuota from -1 to 1,000,000 are required" }, { status: 400 });
    }
    return NextResponse.redirect(new URL("/admin/rate-limits?error=invalid", req.url));
  }

  const existing = await prisma.rateLimitPolicy.findUnique({ where: { id } });
  if (!existing) {
    if (contentType.includes("application/json")) {
      return NextResponse.json({ error: "Policy not found" }, { status: 404 });
    }
    return NextResponse.redirect(new URL("/admin/rate-limits?error=notfound", req.url));
  }

  const updated = await prisma.rateLimitPolicy.update({
    where: { id },
    data:  { dailyQuota, pooled },
  });

  // Audit log
  await prisma.adminAuditLog.create({
    data: {
      adminId:    session.user.id,
      action:     "rate_limit.updated",
      targetType: "rate_limit_policy",
      targetId:   id,
      before:     JSON.stringify({ dailyQuota: existing.dailyQuota, pooled: existing.pooled }),
      after:      JSON.stringify({ dailyQuota, pooled, plan: existing.plan, skillAccessLevel: existing.skillAccessLevel }),
    },
  });

  if (!contentType.includes("application/json")) {
    return NextResponse.redirect(new URL("/admin/rate-limits", req.url));
  }

  return NextResponse.json({ success: true, policy: updated });
}

export async function PATCH(req: NextRequest) {
  return POST(req);
}
