/**
 * api/waitlist/route.ts
 *
 * BUILD P — Early Access Waitlist API
 *
 * POST /api/waitlist
 *   - Validates email and optional fields (Zod)
 *   - Deduplicates on email — returns 200 { joined: false } if already registered
 *   - Creates WaitlistEntry in Neon PostgreSQL
 *   - Rate-limited: 3 attempts per IP per 10 minutes
 *   - RULE 7 error contract: { error: string, code: string }
 *
 * Constitutional Rule: Zero manufactured signups. Every entry must be a genuine
 * form submission. No seed data, no test rows in production.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getRateLimitHeaders } from "@/lib/rate-limit";

// ── Input schema ──────────────────────────────────────────────────────────────

const WaitlistSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("A valid email address is required."),
  name: z
    .string()
    .trim()
    .max(100, "Name must be 100 characters or fewer.")
    .optional(),
  useCase: z
    .string()
    .trim()
    .max(300, "Use-case must be 300 characters or fewer.")
    .optional(),
  source: z
    .enum(["homepage", "pricing", "docs", "cli"])
    .optional()
    .default("homepage"),
  plan: z
    .enum(["pro", "team", "enterprise"])
    .optional(),
});

// ── Rate limit config (3 per IP per 10 min) ───────────────────────────────────

const RATE_LIMIT_OPTIONS = {
  limit: 3,
  windowMs: 10 * 60 * 1000, // 10 minutes
};

// ── POST handler ──────────────────────────────────────────────────────────────

export async function POST(request: NextRequest): Promise<NextResponse> {
  // 1. Rate-limit by IP
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "anonymous";

  const rl = checkRateLimit(`waitlist:${ip}`, RATE_LIMIT_OPTIONS);

  if (!rl.success) {
    return NextResponse.json(
      {
        error: "Too many waitlist submissions from this address. Please try again in 10 minutes.",
        code: "RATE_LIMIT_EXCEEDED",
      },
      {
        status: 429,
        headers: getRateLimitHeaders(rl),
      },
    );
  }

  // 2. Parse and validate body
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON.", code: "INVALID_JSON" },
      { status: 400 },
    );
  }

  const parsed = WaitlistSchema.safeParse(body);
  if (!parsed.success) {
    const firstError = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: firstError?.message ?? "Invalid request data.",
        code: "VALIDATION_ERROR",
        field: firstError?.path.join("."),
      },
      { status: 400 },
    );
  }

  const { email, name, useCase, source, plan } = parsed.data;

  // 3. Check for duplicate — return graceful 200 rather than an error
  const existing = await prisma.waitlistEntry.findUnique({ where: { email } });
  if (existing) {
    // Return the position so the UI can show a meaningful message
    const total = await prisma.waitlistEntry.count();
    return NextResponse.json({ joined: false, alreadyRegistered: true, position: total });
  }


  // 4. Create entry
  try {
    await prisma.waitlistEntry.create({
      data: { email, name, useCase, source, plan },
    });
  } catch (dbError) {
    console.error("[waitlist] database error during entry creation", {
      errorType: dbError instanceof Error ? dbError.name : "unknown",
      // Never log email or PII fields here
    });
    return NextResponse.json(
      {
        error: "Unable to save your waitlist entry. Please try again.",
        code: "DATABASE_ERROR",
      },
      { status: 503 },
    );
  }

  // 5. Return position (total count after insertion)
  const position = await prisma.waitlistEntry.count();

  return NextResponse.json({ joined: true, position }, { status: 201 });
}
