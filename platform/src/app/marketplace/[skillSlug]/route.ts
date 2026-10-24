import { NextResponse } from "next/server";
import { resolveLegacyMarketplaceSkillRoute } from "@/lib/legacy-marketplace-skill-route";

export const dynamic = "force-dynamic";

/** Redirect old one-segment marketplace skill links before rendering a page. */
export async function GET(
  request: Request,
  context: { params: Promise<{ skillSlug: string }> },
): Promise<NextResponse> {
  const { skillSlug } = await context.params;
  const destination = await resolveLegacyMarketplaceSkillRoute(skillSlug);
  return NextResponse.redirect(new URL(destination, request.url), 307);
}
