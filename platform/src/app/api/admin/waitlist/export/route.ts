/**
 * api/admin/waitlist/export/route.ts
 *
 * BUILD P — Waitlist CSV Export (Admin Only)
 *
 * GET /api/admin/waitlist/export
 *   - Admin-gated (role = "admin" via session)
 *   - Returns all WaitlistEntry rows as a UTF-8 CSV download
 *   - Columns: id, email, name, useCase, source, plan, createdAt
 *   - RULE 7 error contract for auth / DB failures
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(): Promise<NextResponse> {
  // 1. Auth gate — admin only
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { role: true, platformOwnership: { select: { id: true } } },
  });

  if (user?.role !== "admin" && !user?.platformOwnership) {
    return NextResponse.json(
      { error: "Administrator access required.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  // 2. Fetch all entries, ordered by signup time
  let entries: Array<{
    id: string;
    email: string;
    name: string | null;
    useCase: string | null;
    source: string;
    plan: string | null;
    createdAt: Date;
  }>;

  try {
    entries = await prisma.waitlistEntry.findMany({
      orderBy: { createdAt: "asc" },
      select: { id: true, email: true, name: true, useCase: true, source: true, plan: true, createdAt: true },
    });
  } catch (dbError) {
    console.error("[admin/waitlist/export] database error", {
      errorType: dbError instanceof Error ? dbError.name : "unknown",
    });
    return NextResponse.json(
      { error: "Database error while fetching waitlist.", code: "DATABASE_ERROR" },
      { status: 503 },
    );
  }

  // 3. Build CSV
  const header = "id,email,name,useCase,source,plan,createdAt";
  const escapeCell = (v: string | null | undefined): string => {
    if (v == null) return "";
    const s = String(v);
    // RFC 4180: wrap in quotes if contains comma, quote, or newline
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = entries.map((e) =>
    [
      escapeCell(e.id),
      escapeCell(e.email),
      escapeCell(e.name),
      escapeCell(e.useCase),
      escapeCell(e.source),
      escapeCell(e.plan),
      escapeCell(e.createdAt.toISOString()),
    ].join(","),
  );

  const csv = [header, ...rows].join("\n");
  const filename = `SkillOS Labs Inc-waitlist-${new Date().toISOString().slice(0, 10)}.csv`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
