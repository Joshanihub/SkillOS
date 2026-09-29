/**
 * SkillOS Labs Inc Platform — Next.js 16 Proxy
 *
 * Replaces deprecated middleware convention with lightweight, Edge-safe request interception:
 *   - Global API rate limiting (in-memory sliding window)
 *   - Fast boundary session presence guard for protected routes
 *   - Defense-in-depth: Full session & admin role authorization executes
 *     authoritatively in Node.js Server Components and Route Handlers via auth().
 *
 * Route protection matrix:
 *   /dashboard/**      → requires authenticated session
 *   /studio/**         → requires authenticated session
 *   /org/**            → requires authenticated session
 *   /admin/**          → requires authenticated session (AdminLayout/page enforces role: admin)
 *   /api/admin/**      → requires authenticated session (route handler enforces role: admin)
 *   /api/auth/**       → public (Auth.js internals)
 *   everything else    → public
 */

import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  createRateLimitExceededResponse,
  RateLimitResult,
} from "@/lib/rate-limit";

const PROTECTED_ROUTES = ["/dashboard", "/studio", "/org", "/admin", "/answers"];
const ADMIN_API_ROUTES = ["/api/admin"];

/**
 * Checks for the presence of an Auth.js / NextAuth session cookie.
 * Supports standard HTTP, HTTPS (__Secure- prefix), and legacy NextAuth cookie names.
 */
function hasSessionCookie(req: NextRequest): boolean {
  return (
    req.cookies.has("authjs.session-token") ||
    req.cookies.has("__Secure-authjs.session-token") ||
    req.cookies.has("next-auth.session-token") ||
    req.cookies.has("__Secure-next-auth.session-token")
  );
}

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const requestedPath = `${pathname}${search}`;
  const isApi = pathname.startsWith("/api/");
  const isAdminApi = ADMIN_API_ROUTES.some((r) => pathname.startsWith(r));
  const isProtectedRoute = PROTECTED_ROUTES.some((r) => pathname.startsWith(r));

  // ─── 1. Rate Limiting for API routes ───────────────────────────────────────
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

  // ─── 2. Boundary Session Guards ───────────────────────────────────────────
  const isAuthenticated = hasSessionCookie(req);

  // Admin API routes: fail-closed 401 if unauthenticated
  if (isAdminApi && !isAuthenticated) {
    return NextResponse.json(
      { error: "Authentication required", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  // Protected page routes: redirect to login if no session cookie exists
  if (isProtectedRoute && !isAuthenticated) {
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
}

export default proxy;

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|public/).*)",
  ],
};
