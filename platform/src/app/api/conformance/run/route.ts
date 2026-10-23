/**
 * POST /api/conformance/run
 *
 * Accepts conformance declarations for review. It cannot execute arbitrary
 * submitted tools, so all behavioral checks remain UNVERIFIED.
 */

import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { evaluateToolConformance } from "@/lib/conformance-runner";

export const dynamic = "force-dynamic";

const MAX_DECLARATION_BODY_BYTES = 8_192;

const RunConformanceSchema = z.object({
  toolName: z.string().trim().min(1).max(100),
  authRequirement: z.enum(["api_key", "session", "passport", "none", "unknown"]).optional(),
  sideEffectClass: z.enum(["read", "mutate", "execute", "financial", "undeclared"]).optional(),
  hasEvidence: z.boolean().optional(),
  handlesUnavailable: z.boolean().optional(),
  recordsPolicy: z.boolean().optional(),
}).strict();

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = randomUUID();
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_DECLARATION_BODY_BYTES) {
    return NextResponse.json(
      { error: "Declaration payload is too large.", requestId },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  let json: unknown;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_DECLARATION_BODY_BYTES) {
      return NextResponse.json(
        { error: "Declaration payload is too large.", requestId },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }
    json = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON.", requestId },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = RunConformanceSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid conformance declaration.", details: parsed.error.issues, requestId },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const { toolName, ...declarations } = parsed.data;
    const receipt = await evaluateToolConformance({ name: toolName, ...declarations });
    return NextResponse.json(receipt, {
      status: 200,
      headers: { "Cache-Control": "no-store", "X-Request-Id": requestId },
    });
  } catch (error) {
    const errorType = error instanceof Error ? error.name : "unknown";
    console.error(`[conformance/run] requestId=${requestId} stage=declaration_receipt errorType=${errorType}`);
    return NextResponse.json(
      { error: "Conformance declaration could not be recorded.", requestId },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
