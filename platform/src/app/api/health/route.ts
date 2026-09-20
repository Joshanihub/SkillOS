import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

/**
 * REPAIR 7: System Health & Connectivity Endpoint
 *
 * Public callers receive sanitized operational status without leaking internal database
 * counts (skillCount, memoryRecords) or system topology.
 * Authenticated admins receive comprehensive telemetry.
 * Database connectivity failures return HTTP 503 with standardized RULE 7 error contract
 * and zero leaked credentials or raw SQLSTATE exceptions.
 */
export async function GET() {
  try {
    // Quick DB connectivity check
    await prisma.$queryRaw`SELECT 1`;

    let isAdmin = false;
    try {
      const session = await auth();
      isAdmin = session?.user?.role === "admin";
    } catch {
      // In standalone tests or unauthenticated contexts, default safely to public mode
      isAdmin = false;
    }

    // Public health response — never leak internal metrics to anonymous callers
    const responseData: Record<string, unknown> = {
      status: "ok",
      database: "connected",
      timestamp: new Date().toISOString(),
    };

    // Include detailed inventory telemetry if and only if caller is authenticated admin
    if (isAdmin) {
      const [skillCount, memoryCount] = await Promise.all([
        prisma.skill.count().catch(() => 0),
        prisma.memoryRecord.count().catch(() => 0),
      ]);
      responseData.skillCount = skillCount;
      responseData.skillsInRegistry = skillCount;
      responseData.memoryRecords = memoryCount;
    }

    return NextResponse.json(responseData);
  } catch (error: unknown) {
    // REPAIR 7: Database exceptions sanitized; never expose raw error strings, credentials, or SQL details
    console.error("[Health API Error]", error);
    return NextResponse.json(
      {
        status: "degraded",
        database: "unavailable",
        error: "Database connectivity check failed",
        code: "DATABASE_UNAVAILABLE",
      },
      { status: 503 }
    );
  }
}
