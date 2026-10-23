import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveUserApiCaller } from "@/lib/user-api-auth";

const DEFAULT_RULES_YAML = `# SkillOS Labs Inc Global Workspace Rules
# File: SkillOS Labs Inc.rules.yaml (or .SkillOS Labs Incrules)
# Saving these rules enables automatic injection into subsequent skill activations.

version: "1.0"
workspace:
  name: "SkillOS Labs Inc Project"
  environment: "production"

engineering_standards:
  language: "typescript"
  framework: "nextjs-app-router"
  database: "postgresql-with-prisma"
  principles:
    - "Server components by default; reserve 'use client' only for interactive leaves."
    - "Zero unvalidated input: all network and user inputs must pass strict Zod schemas."
    - "No raw SQL: all relational data queries must use Prisma ORM bindings."
    - "Every external service failure must be handled explicitly with structured errors."

security_and_privacy:
  pii_policy: "strict_redaction"
  prohibited:
    - "Never log tokens, passwords, credentials, or customer PII in console or traces."
    - "Never commit raw secrets, .env files, or private keys to source control."
  cryptography:
    algorithm: "AES-256-GCM"
    key_derivation: "PBKDF2-SHA256"

agent_behavior:
  autonomy_level: "semi_autonomous"
  quality_gates:
    pre_execution: "verify_dependencies_and_syntax"
    pre_presentation: "run_pre_mortem_and_3am_test"
`;

const saveRulesSchema = z.object({
  title: z.string().trim().min(1).max(100).default("SkillOS Labs Inc.rules.yaml"),
  content: z.string().min(1, "Rules content cannot be empty.").max(65536, "Rules content exceeds 64KB limit."),
}).strict();

export const dynamic = "force-dynamic";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status, headers: { "Cache-Control": "private, no-store" } });
}

/**
 * Retrieves the active project rules for the authenticated user.
 * Returns the latest saved standard rule or the default SkillOS Labs Inc template.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authorization = await resolveUserApiCaller(request);
  if (!authorization.ok) return errorResponse(authorization.status, authorization.error, authorization.code);
  if (!authorization.caller) return errorResponse(401, "Authentication is required.", "UNAUTHORIZED");
  const userId = authorization.caller.userId;

  try {
    const existing = await prisma.memoryRecord.findFirst({
      where: {
        userId,
        category: "standard",
        OR: [
          { title: "SkillOS Labs Inc.rules.yaml" },
          { tags: { has: "project_rules" } },
        ],
      },
      orderBy: { timestamp: "desc" },
      select: {
        id: true,
        title: true,
        content: true,
        timestamp: true,
      },
    });

    if (existing) {
      return NextResponse.json({
        rules: {
          id: existing.id,
          title: existing.title,
          content: existing.content,
          timestamp: existing.timestamp.toISOString(),
          isDefault: false,
        },
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    return NextResponse.json({
      rules: {
        id: null,
        title: "SkillOS Labs Inc.rules.yaml",
        content: DEFAULT_RULES_YAML,
        timestamp: null,
        isDefault: true,
      },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[rules-api] GET failed:", error instanceof Error ? error.message : "unknown");
    return errorResponse(503, "Failed to load project rules from storage.", "RULES_STORAGE_UNAVAILABLE");
  }
}

/**
 * Upserts the active project rules for the authenticated user.
 * Stores in the MemoryRecord model with category 'standard' and tag 'project_rules'.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Authentication is required.", "UNAUTHORIZED");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "A valid JSON payload is required.", "INVALID_JSON");
  }

  const parsed = saveRulesSchema.safeParse(body);
  if (!parsed.success) {
    const errorMessage = parsed.error.issues[0]?.message ?? "Invalid rules payload.";
    return errorResponse(422, errorMessage, "INVALID_RULES_PAYLOAD");
  }

  try {
    const existing = await prisma.memoryRecord.findFirst({
      where: {
        userId: session.user.id,
        category: "standard",
        OR: [
          { title: "SkillOS Labs Inc.rules.yaml" },
          { tags: { has: "project_rules" } },
        ],
      },
      orderBy: { timestamp: "desc" },
      select: { id: true },
    });

    let savedRecord;
    if (existing) {
      savedRecord = await prisma.memoryRecord.update({
        where: { id: existing.id },
        data: {
          title: parsed.data.title,
          content: parsed.data.content,
          timestamp: new Date(),
        },
        select: {
          id: true,
          title: true,
          content: true,
          timestamp: true,
        },
      });
    } else {
      savedRecord = await prisma.memoryRecord.create({
        data: {
          userId: session.user.id,
          title: parsed.data.title,
          category: "standard",
          content: parsed.data.content,
          tags: ["project_rules", "mcp_runtime", "standard"],
          timestamp: new Date(),
        },
        select: {
          id: true,
          title: true,
          content: true,
          timestamp: true,
        },
      });
    }

    return NextResponse.json({
      success: true,
      rules: {
        id: savedRecord.id,
        title: savedRecord.title,
        content: savedRecord.content,
        timestamp: savedRecord.timestamp.toISOString(),
        isDefault: false,
      },
    });
  } catch (error) {
    console.error("[rules-api] POST failed:", error instanceof Error ? error.message : "unknown");
    return errorResponse(503, "Failed to persist project rules to storage.", "RULES_STORAGE_UNAVAILABLE");
  }
}
