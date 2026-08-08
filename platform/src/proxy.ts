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

const PROTECTED_ROUTES = ["/dashboard", "/studio", "/org"];
const ADMIN_ROUTES = ["/admin", "/api/admin"];

export default auth(async (req: NextRequest & { auth: any }) => {
  const { pathname } = req.nextUrl;
  const session = (req as any).auth;

  const isApi = pathname.startsWith("/api/");
  const isAdminRoute = ADMIN_ROUTES.some((r) => pathname.startsWith(r));
  const isProtectedRoute = PROTECTED_ROUTES.some((r) => pathname.startsWith(r));

  // Admin route check
  if (isAdminRoute) {
    if (!session) {
      return isApi
        ? NextResponse.json({ error: "Authentication required" }, { status: 401 })
        : NextResponse.redirect(new URL(`/login?from=${encodeURIComponent(pathname)}`, req.url));
    }
    if (session.user?.role !== "admin") {
      return isApi
        ? NextResponse.json({ error: "Forbidden — admin access required" }, { status: 403 })
        : NextResponse.redirect(new URL("/dashboard", req.url));
    }
  }

  // Protected route check
  if (isProtectedRoute && !session) {
    return NextResponse.redirect(
      new URL(`/login?from=${encodeURIComponent(pathname)}`, req.url)
    );
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|public/).*)",
  ],
};
