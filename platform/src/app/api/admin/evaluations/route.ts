/**
 * /api/admin/evaluations
 *
 * GET  - List recent skill evaluation runs with pass^k and pass@k metrics
 * POST - Trigger an evaluation run for a specified registry skill
 *
 * Admin-only. Follows SkillOS Labs Inc Constitution Part H (Evaluation System).
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  runSkillEvaluation,
  defaultEvaluationStorage,
  EvaluationServiceError,
  type EvaluationCase,
  type EvaluationRun,
} from "@/lib/evaluation";

export async function GET() {
  let session = null;
  try {
    session = await auth();
  } catch {
    session = null;
  }

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Authentication required", code: "UNAUTHENTICATED" }, { status: 401 });
  }
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Admin access required", code: "FORBIDDEN" }, { status: 403 });
  }

  try {
    // Both result history and validation history must be available. Returning an
    // empty list after a database failure would be a false absence claim.
    const [storedRuns, validationResults] = await Promise.all([
      defaultEvaluationStorage.listRunsForSkill("all"),
      prisma.validationResult.findMany({
        take: 20,
        orderBy: { validatedAt: "desc" },
        include: { skill: { select: { skillName: true, displayName: true } } },
      }),
    ]);

    return NextResponse.json({
      runs: storedRuns,
      validationHistory: validationResults,
    });
  } catch (error: unknown) {
    console.error("[/api/admin/evaluations] history unavailable", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      {
        error: "Evaluation history is unavailable. The platform cannot confirm whether prior evaluation runs exist.",
        code: "EVALUATION_HISTORY_UNAVAILABLE",
      },
      { status: 503 },
    );
  }
}

export async function POST(req: NextRequest) {
  let session = null;
  try {
    session = await auth();
  } catch {
    session = null;
  }

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Authentication required", code: "UNAUTHENTICATED" }, { status: 401 });
  }
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Admin access required", code: "FORBIDDEN" }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      skillName?: string;
      kValue?: number;
      cases?: EvaluationCase[];
    };

    const result = await runSkillEvaluation({
      skillName: body.skillName ?? "",
      kValue: body.kValue,
      cases: body.cases,
    });
    const runResult: EvaluationRun = result.run;

    // The durable evaluation receipt above is authoritative. Admin-event logging
    // is recorded separately and its status is disclosed if that secondary log
    // cannot be written.
    let auditLogStatus: "recorded" | "unavailable" = "recorded";
    try {
      await prisma.adminAuditLog.create({
        data: {
          adminId: session.user.id,
          action: "skill.evaluate",
          targetType: "skill",
          targetId: result.skill.skillName,
          after: JSON.stringify({
            runId: runResult.id,
            finalVerdict: runResult.finalVerdict,
            passToTheK: runResult.passToTheK,
            passAtK: runResult.passAtK,
            kValue: runResult.kValue,
          }),
        },
      });
    } catch (error: unknown) {
      auditLogStatus = "unavailable";
      console.error("[/api/admin/evaluations] admin event log unavailable", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    }

    return NextResponse.json({ run: runResult, provider: result.provider, auditLogStatus }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof EvaluationServiceError) {
      console.error("[/api/admin/evaluations] evaluation request rejected", {
        code: error.code,
        errorName: error.name,
      });
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[/api/admin/evaluations] evaluation failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Evaluation failed before a result was recorded.", code: "EVALUATION_ERROR" },
      { status: 500 },
    );
  }
}
