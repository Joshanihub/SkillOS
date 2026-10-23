/**
 * Promotion decisions remain disabled until measurements are collected from a
 * real model runtime and independently validated. Client-submitted metrics are
 * not sufficient evidence for promotion.
 */
import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';

export async function POST() {
  return NextResponse.json(
    {
      error: "Promotion evidence is unavailable. Client-submitted metrics cannot establish runtime quality or readiness.",
      code: "PROMOTION_EVIDENCE_UNAVAILABLE",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
