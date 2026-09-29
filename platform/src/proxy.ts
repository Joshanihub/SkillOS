/**
 * SkillOS Labs Inc Platform — Next.js Proxy
 *
 * Edge-safe request interception for API rate limiting and boundary session
 * presence checks. Authoritative authorization remains in route handlers and
 * server components.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  createRateLimitExceededResponse,
  RateLimitResult,
} from "@/lib/rate-limit";

const PROTECTED_ROUTES = ["/dashboard", "/studio", "/org", "/admin", "/answers"];
const ADMIN_API_ROUTES = ["/api/admin"];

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
  const isAdminApi = ADMIN_API_ROUTES.some((route) => pathname.startsWith(route));
  const isProtectedRoute = PROTECTED_ROUTES.some((route) => pathname.startsWith(route));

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
      rateLimitResult = checkRateLimit(`${clientIp}:${isAuthRoute ? "auth" : "api"}`, {
        limit,
        windowMs: 60_000,
      });

      if (!rateLimitResult.success) {
        return createRateLimitExceededResponse(rateLimitResult);
      }
    }
  }

  const isAuthenticated = hasSessionCookie(req);
  if (isAdminApi && !isAuthenticated) {
    return NextResponse.json(
      { error: "Authentication required", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  if (isProtectedRoute && !isAuthenticated) {
    return NextResponse.redirect(
      new URL(`/login?from=${encodeURIComponent(requestedPath)}`, req.url),
    );
  }

  const response = NextResponse.next();
  if (rateLimitResult) {
    response.headers.set("X-RateLimit-Limit", String(rateLimitResult.limit));
    response.headers.set("X-RateLimit-Remaining", String(rateLimitResult.remaining));
    response.headers.set("X-RateLimit-Reset", String(Math.ceil(rateLimitResult.reset / 1000)));
  }
  return response;
}

export default proxy;

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|public/).*)"],
};