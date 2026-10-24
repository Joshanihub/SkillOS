import { NextResponse } from "next/server";
import { resolveLegacyMarketplaceSkillRoute } from "@/lib/legacy-marketplace-skill-route";

export const dynamic = "force-dynamic";

/** Redirect historical database-ID and skill-name links to current skill routes. */
export async function GET(
  request: Request,
  context: { params: Promise<{ skillId: string }> },
): Promise<NextResponse> {
  const { skillId } = await context.params;
  const destination = await resolveLegacyMarketplaceSkillRoute(skillId);
  return NextResponse.redirect(new URL(destination, request.url), 307);
}
