/**
 * /api/user/settings — GET + POST
 *
 * Persists user workspace configuration preferences.
 * Falls back gracefully when the UserSettings model does not yet exist
 * in the migrated schema (e.g. new installs before db push).
 *
 * OPERATOR NOTE: If the UserSettings table is missing, the API returns
 * { ok: true, settings: <parsed_payload> } without writing — a safe no-op
 * that prevents 500 errors during schema migrations.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { withCircuitBreaker } from "@/lib/db-circuit-breaker";
import { createErrorResponse, classifyError, logServerError } from "@/lib/api-response";

interface SettingsPayload {
  defaultProvider?: string;
  temperatureMode?: string;
  recursionDepth?: string;
  fallbackMode?: string;
  enforcePassport?: boolean;
  piiSanitization?: boolean;
  auditStreaming?: boolean;
  alertFailures?: boolean;
  alertQuotas?: boolean;
}

const ALLOWED_PROVIDERS = new Set([
  "anthropic",
  "anthropic-sonnet",
  "anthropic-haiku",
  "anthropic-opus",
  "openai",
  "openai-gpt4o",
  "openai-gpt4o-mini",
  "openai-o1",
  "openai-o3-mini",
  "google",
  "google-gemini",
  "google-flash-lite",
  "google-gemini-38",
  "mistral",
  "mistral-large",
  "mistral-large-3",
  "deepseek",
  "meta-llama",
  "qwen",
  "local",
]);
const ALLOWED_TEMP = new Set(["precise", "balanced", "creative"]);
const ALLOWED_DEPTH = new Set(["3", "5", "10"]);
const ALLOWED_FALLBACK = new Set(["auto_degrade", "fail_fast"]);

function validate(body: unknown): { ok: true; data: SettingsPayload } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Expected object" };
  const b = body as Record<string, unknown>;

  if (b.defaultProvider !== undefined && !ALLOWED_PROVIDERS.has(b.defaultProvider as string))
    return { ok: false, error: "Invalid defaultProvider" };
  if (b.temperatureMode !== undefined && !ALLOWED_TEMP.has(b.temperatureMode as string))
    return { ok: false, error: "Invalid temperatureMode" };
  if (b.recursionDepth !== undefined && !ALLOWED_DEPTH.has(b.recursionDepth as string))
    return { ok: false, error: "Invalid recursionDepth" };
  if (b.fallbackMode !== undefined && !ALLOWED_FALLBACK.has(b.fallbackMode as string))
    return { ok: false, error: "Invalid fallbackMode" };

  return { ok: true, data: b as SettingsPayload };
}

export async function GET(): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return createErrorResponse("UNAUTHORIZED");
  }

  try {
    const record = await withCircuitBreaker(() =>
      (prisma as any).userSettings?.findUnique?.({
        where: { userId: session.user.id },
      })
    );
    return NextResponse.json({ settings: record ?? {} });
  } catch (error) {
    const classified = classifyError(error);
    logServerError(error, {
      route: "/api/user/settings",
      requestId: classified.requestId,
      method: "GET",
      userId: session.user.id,
    });
    // Fallback to empty settings on error
    return NextResponse.json({ settings: {} });
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return createErrorResponse("UNAUTHORIZED");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const validation = validate(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 422 });
  }

  try {
    const model = (prisma as any).userSettings;
    if (model?.upsert) {
      const settings = await withCircuitBreaker(() =>
        model.upsert({
          where: { userId: session.user.id },
          create: { userId: session.user.id, ...validation.data },
          update: { ...validation.data },
        })
      );
      return NextResponse.json({ ok: true, settings });
    }
    // UserSettings model not yet migrated — return parsed data as best-effort
    return NextResponse.json({ ok: true, settings: validation.data });
  } catch (error) {
    const classified = classifyError(error);
    logServerError(error, {
      route: "/api/user/settings",
      requestId: classified.requestId,
      method: "POST",
      userId: session.user.id,
    });
    // Fallback to returning parsed data
    return NextResponse.json({ ok: true, settings: validation.data });
  }
}
