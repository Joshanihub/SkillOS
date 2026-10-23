/**
 * /api/user/settings — GET + POST
 *
 * Persists account preferences in the UserSettings table.
 * Storage failures return 503; the endpoint never reports unsaved values as saved.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { withCircuitBreaker } from "@/lib/db-circuit-breaker";
import { createErrorResponse, classifyError, logServerError } from "@/lib/api-response";
import { z } from "zod";
import {
  USER_MODEL_PROVIDERS,
  USER_TEMPERATURE_MODES,
} from "@/lib/user-settings-constants";

const settingsSchema = z.object({
  // Values match the provider adapters exposed by src/lib/adapters.
  defaultProvider: z.enum(USER_MODEL_PROVIDERS).optional(),
  temperatureMode: z.enum(USER_TEMPERATURE_MODES).optional(),
}).strict().refine((settings) => Object.keys(settings).length > 0, {
  message: "Provide at least one supported preference to save.",
});

const SETTINGS_UNAVAILABLE = {
  error: "Settings could not be saved or loaded because account settings storage is unavailable.",
  code: "SETTINGS_STORAGE_UNAVAILABLE",
} as const;

export async function GET(): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return createErrorResponse("UNAUTHORIZED");
  }

  try {
    const model = prisma.userSettings;
    if (!model?.findUnique) {
      return NextResponse.json(SETTINGS_UNAVAILABLE, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const record = await withCircuitBreaker(() =>
      model.findUnique({
        where: { userId: session.user.id },
      })
    );
    return NextResponse.json({ settings: record ?? {} }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const classified = classifyError(error);
    logServerError(error, {
      route: "/api/user/settings",
      requestId: classified.requestId,
      method: "GET",
      userId: session.user.id,
    });
    return NextResponse.json(SETTINGS_UNAVAILABLE, { status: 503, headers: { "Cache-Control": "no-store" } });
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

  const validation = settingsSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json({ error: "Invalid settings payload", issues: validation.error.issues }, { status: 422 });
  }

  try {
    const model = prisma.userSettings;
    if (!model?.upsert) {
      return NextResponse.json(SETTINGS_UNAVAILABLE, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const settings = await withCircuitBreaker(() =>
      model.upsert({
        where: { userId: session.user.id },
        create: { userId: session.user.id, ...validation.data },
        update: { ...validation.data },
      })
    );
    return NextResponse.json({ ok: true, settings }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const classified = classifyError(error);
    logServerError(error, {
      route: "/api/user/settings",
      requestId: classified.requestId,
      method: "POST",
      userId: session.user.id,
    });
    return NextResponse.json(SETTINGS_UNAVAILABLE, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
