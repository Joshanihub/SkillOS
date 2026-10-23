import { NextRequest, NextResponse } from "next/server";
import { probeStoredConnector } from "@/lib/connector-probe";
import { resolveUserApiCaller } from "@/lib/user-api-auth";

export const dynamic = "force-dynamic";

/** Tests only the signed-in user's stored credential and never returns its value. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const authorization = await resolveUserApiCaller(request, { requiredScope: "write" });
  if (!authorization.ok) return NextResponse.json({ error: authorization.error, code: authorization.code }, { status: authorization.status });
  if (!authorization.caller) return NextResponse.json({ error: "Authentication is required.", code: "UNAUTHORIZED" }, { status: 401 });

  const { slug } = await params;
  const result = await probeStoredConnector({ userId: authorization.caller.userId, slug });
  if (!result.ok) return NextResponse.json({ error: result.message, code: result.code }, { status: result.status });
  return NextResponse.json({
    success: true,
    testedAt: result.testedAt.toISOString(),
    verificationLevel: result.verificationLevel,
    message: result.message,
  });
}
