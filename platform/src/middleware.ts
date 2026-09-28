/**
 * SkillOS Platform — Next.js Middleware
 *
 * Route protection matrix:
 *   /dashboard/**      → requires authenticated session
 *   /studio/**         → requires authenticated session
 *   /org/**            → requires authenticated session
 *   /admin/**          → requires role: admin
 *   /api/admin/**      → requires role: admin
 *   /api/auth/**       → public (NextAuth internals)
 *   everything else    → public
 *
 * For API routes: returns JSON 401/403.
 * For page routes: redirects to /login with ?from= param.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  checkRateLimit,
  createRateLimitExceededResponse,
  RateLimitResult,
} from "@/lib/rate-limit";

const PROTECTED_ROUTES = ["/dashboard", "/studio", "/org"];
const ADMIN_ROUTES = ["/admin", "/api/admin"];

export default auth(async (req: NextRequest & { auth: any }) => {
  const { pathname, search } = req.nextUrl;
  const requestedPath = `${pathname}${search}`;
  const session = (req as any).auth;

  const isApi = pathname.startsWith("/api/");
  const isAdminRoute = ADMIN_ROUTES.some((r) => pathname.startsWith(r));
  const isProtectedRoute = PROTECTED_ROUTES.some((r) => pathname.startsWith(r));

  // Rate Limiting (REPAIR 10B / REPAIR 20)
  let rateLimitResult: RateLimitResult | null = null;
  if (isApi) {
    const isExempt =
      pathname.startsWith("/api/inngest") ||
      pathname.startsWith("/api/billing/webhook") ||
      pathname.startsWith("/api/health");

    if (!isExempt) {
      const clientIp =
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req.headers.get("x-real-ip") ||
        "127.0.0.1";

      const isAuthRoute = pathname.startsWith("/api/auth");
      const limit = isAuthRoute ? 30 : 60;
      const rateLimitKey = `${clientIp}:${isAuthRoute ? "auth" : "api"}`;
      rateLimitResult = checkRateLimit(rateLimitKey, { limit, windowMs: 60_000 });

      if (!rateLimitResult.success) {
        return createRateLimitExceededResponse(rateLimitResult);
      }
    }
  }

  // Admin route check
  if (isAdminRoute) {
    if (!session) {
      return isApi
        ? NextResponse.json({ error: "Authentication required", code: "UNAUTHORIZED" }, { status: 401 })
        : NextResponse.redirect(new URL(`/login?from=${encodeURIComponent(requestedPath)}`, req.url));
    }
    if (session.user?.role !== "admin") {
      return isApi
        ? NextResponse.json({ error: "Forbidden — admin access required", code: "FORBIDDEN" }, { status: 403 })
        : NextResponse.redirect(new URL("/dashboard", req.url));
    }
  }

  // Protected route check
  if (isProtectedRoute && !session) {
    return NextResponse.redirect(
      new URL(`/login?from=${encodeURIComponent(requestedPath)}`, req.url)
    );
  }

  const res = NextResponse.next();
  if (rateLimitResult) {
    res.headers.set("X-RateLimit-Limit", String(rateLimitResult.limit));
    res.headers.set("X-RateLimit-Remaining", String(rateLimitResult.remaining));
    res.headers.set("X-RateLimit-Reset", String(Math.ceil(rateLimitResult.reset / 1000)));
  }

  return res;
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|public/).*)",
  ],
};
