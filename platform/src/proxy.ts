/**
 * SkillOS Labs Inc Platform — Next.js Proxy
 *
 * Edge-safe request interception for API rate limiting, security headers,
 * and boundary session presence checks. Authoritative authorization remains
 * in route handlers and server components.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  createRateLimitExceededResponse,
  RateLimitResult,
} from "@/lib/rate-limit";
import { resolveMcpRateLimitPerMinute, shouldRejectRateLimitedRequest } from "@/lib/rate-limit-policy";

const PROTECTED_ROUTES = ["/dashboard", "/studio", "/admin", "/answers"];
const ADMIN_API_ROUTES = ["/api/admin"];

function hasSessionCookie(req: NextRequest): boolean {
  return (
    req.cookies.has("authjs.session-token") ||
    req.cookies.has("__Secure-authjs.session-token") ||
    req.cookies.has("next-auth.session-token") ||
    req.cookies.has("__Secure-next-auth.session-token")
  );
}

function applySecurityHeaders(response: NextResponse) {
  const isDev = process.env.NODE_ENV === "development";
  // Content Security Policy
  // Allows Next.js, Vercel Analytics, Stripe, and consented PostHog ingestion
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://vercel.live https://va.vercel-scripts.com https://js.stripe.com https://*.posthog.com`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: https: blob:",
    "font-src 'self' https://fonts.gstatic.com data:",
    "connect-src 'self' https://vercel.live https://*.vercel.com https://api.stripe.com https://*.posthog.com wss://*.pusher.com",
    "worker-src 'self' blob: data:",
    "frame-src 'self' https://js.stripe.com https://hooks.stripe.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");

  response.headers.set("Content-Security-Policy", csp);

  // HSTS: Force HTTPS for 1 year, including subdomains
  response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");

  // Prevent MIME type sniffing
  response.headers.set("X-Content-Type-Options", "nosniff");

  // Prevent clickjacking
  response.headers.set("X-Frame-Options", "DENY");

  // XSS Protection (legacy, but doesn't hurt)
  response.headers.set("X-XSS-Protection", "1; mode=block");

  // Referrer Policy: Only send origin on cross-origin requests
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  // Permissions Policy: Disable unnecessary browser features
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), interest-cohort=()"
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
      const isMcpRoute = pathname.startsWith("/api/mcp");
      const limit = isAuthRoute
        ? 30
        : isMcpRoute
          ? resolveMcpRateLimitPerMinute({ clientIp, hostname: req.nextUrl.hostname })
          : 60;
      rateLimitResult = checkRateLimit(`${clientIp}:${isAuthRoute ? "auth" : "api"}`, {
        limit,
        windowMs: 60_000,
      });

      if (shouldRejectRateLimitedRequest(rateLimitResult)) {
        const response = createRateLimitExceededResponse(rateLimitResult);
        applySecurityHeaders(response);
        return response;
      }
    }
  }

  const isAuthenticated = hasSessionCookie(req);
  if (isAdminApi && !isAuthenticated) {
    const response = NextResponse.json(
      { error: "Authentication required", code: "UNAUTHORIZED" },
      { status: 401 },
    );
    applySecurityHeaders(response);
    return response;
  }

  if (isProtectedRoute && !isAuthenticated) {
    const response = NextResponse.redirect(
      new URL(`/login?from=${encodeURIComponent(requestedPath)}`, req.url),
    );
    applySecurityHeaders(response);
    return response;
  }

  const response = NextResponse.next();

  // Apply security headers to all responses
  applySecurityHeaders(response);

  // Add rate limit headers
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
