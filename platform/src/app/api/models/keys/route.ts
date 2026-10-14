import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { encryptConnectorConfig, decryptConnectorConfig } from "@/lib/connector-crypto";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const SUPPORTED_PROVIDERS = [
  {
    slug: "anthropic",
    name: "Anthropic",
    defaultModel: "claude-sonnet-5",
    description: "Primary SkillOS Labs Inc execution engine. Claude 3.7 Sonnet (hybrid reasoning), Claude 3.5 Sonnet, and Claude 3.5 Haiku. Prompt caching, 1M context, MCP tool integration.",
    envKey: "ANTHROPIC_API_KEY",
    priority: 1,
    contextWindow: "1M",
    bestFor: "Architecture, Skill Execution & Complex Debugging",
  },
  {
    slug: "gemini",
    name: "Google Gemini",
    defaultModel: "gemini-3.8-flash",
    description: "Fast failover provider and evaluation grader. Gemini 2.5 Flash / 3.8 Flash with built-in reasoning, ultra-low latency, and 1M context for knowledge ingestion.",
    envKey: "GEMINI_API_KEY",
    priority: 2,
    contextWindow: "1M",
    bestFor: "Fast Failover, Evaluation Grading & Knowledge Ingestion",
  },
  {
    slug: "openai",
    name: "OpenAI",
    defaultModel: "gpt-5.4",
    description: "Independent cross-provider evaluation grader only (GPT-4o, o1, o3-mini, GPT-5.4). Eliminates correlated grader bias. Separate budget per MID v12 P9.",
    envKey: "OPENAI_API_KEY",
    priority: 3,
    contextWindow: "128K",
    bestFor: "Independent Skill Evaluation & Grading Only",
  },
  {
    slug: "mistral",
    name: "Mistral AI",
    defaultModel: "mistral-large-3",
    description: "Mistral Large 3 — European sovereign AI for GDPR-regulated and data-residency workloads. Open-weights lineage, strong code and multilingual reasoning.",
    envKey: "MISTRAL_API_KEY",
    priority: 4,
    contextWindow: "128K",
    bestFor: "EU Data Residency & GDPR-Regulated Workloads",
  },
  {
    slug: "openrouter",
    name: "OpenRouter",
    defaultModel: "anthropic/claude-sonnet-5",
    description: "Universal model router with high concurrency and diverse fallbacks across all supported frontier providers.",
    envKey: "OPENROUTER_API_KEY",
    priority: 5,
    contextWindow: "Dynamic",
    bestFor: "Emergency Capacity & Global Model Diversity",
  },
] as const;


function maskKey(key: string): string {
  if (!key || key.length < 8) return "••••••••";
  const start = key.slice(0, 4);
  const end = key.slice(-4);
  return `${start}••••••••${end}`;
}

async function ensureModelConnector(slug: string, name: string) {
  return await prisma.connector.upsert({
    where: { slug },
    create: {
      slug,
      name,
      description: `BYOK API Key connector for ${name} model execution.`,
      category: "AI Models",
      authType: "api_key",
      status: "active",
      configSchema: JSON.stringify({
        type: "object",
        properties: { secret: { type: "string", title: "API Key" } },
        required: ["secret"],
      }),
    },
    update: {
      name,
      category: "AI Models",
      status: "active",
    },
  });
}

/**
 * Lists model provider statuses for the authenticated user.
 * Returns platform availability status and user-specific BYOK masked keys.
 */
export async function GET(): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const userConnectors = await prisma.userConnector.findMany({
      where: {
        userId: session.user.id,
        connector: { category: "AI Models" },
        revokedAt: null,
      },
      include: { connector: true },
    });

    const userKeysMap = new Map<string, { maskedKey: string; connectedAt: Date; testedAt: Date | null }>();

    for (const uc of userConnectors) {
      try {
        const decrypted = decryptConnectorConfig(uc.encryptedConfig);
        if (decrypted.secret) {
          userKeysMap.set(uc.connector.slug, {
            maskedKey: maskKey(decrypted.secret),
            connectedAt: uc.connectedAt,
            testedAt: uc.testedAt,
          });
        }
      } catch (err) {
        console.warn(`[model-engine] Failed to decrypt user connector ${uc.id}:`, err);
      }
    }

    const providers = SUPPORTED_PROVIDERS.map((p) => {
      const platformConfigured = Boolean(process.env[p.envKey]);
      const userKey = userKeysMap.get(p.slug);

      return {
        ...p,
        platformConfigured,
        byokConfigured: Boolean(userKey),
        maskedKey: userKey?.maskedKey ?? null,
        connectedAt: userKey?.connectedAt ?? null,
        testedAt: userKey?.testedAt ?? null,
        status: userKey ? "byok" : platformConfigured ? "platform" : "unconfigured",
      };
    });

    return NextResponse.json({ providers });
  } catch (error) {
    console.error("[model-engine] GET failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Failed to load model configurations" }, { status: 500 });
  }
}

const saveKeySchema = z.object({
  provider: z.enum(["anthropic", "openai", "gemini", "mistral", "openrouter"]),
  apiKey: z.string().trim().min(8, "API key must be at least 8 characters").max(256),
});

/**
 * Stores or updates an encrypted BYOK API key for a model provider.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = saveKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid key configuration." },
      { status: 422 }
    );
  }

  const { provider, apiKey } = parsed.data;
  const providerMeta = SUPPORTED_PROVIDERS.find((p) => p.slug === provider);
  if (!providerMeta) {
    return NextResponse.json({ error: "Unsupported provider." }, { status: 400 });
  }

  try {
    const connector = await ensureModelConnector(providerMeta.slug, providerMeta.name);
    const encrypted = encryptConnectorConfig({ secret: apiKey });

    const userConnector = await prisma.userConnector.upsert({
      where: {
        userId_connectorId: {
          userId: session.user.id,
          connectorId: connector.id,
        },
      },
      create: {
        userId: session.user.id,
        connectorId: connector.id,
        encryptedConfig: encrypted,
        testedAt: new Date(),
      },
      update: {
        encryptedConfig: encrypted,
        testedAt: new Date(),
        revokedAt: null,
      },
    });

    return NextResponse.json({
      success: true,
      provider,
      maskedKey: maskKey(apiKey),
      connectedAt: userConnector.connectedAt,
    });
  } catch (error) {
    console.error("[model-engine] POST failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Failed to persist model credential." }, { status: 500 });
  }
}

const deleteKeySchema = z.object({
  provider: z.enum(["anthropic", "openai", "gemini", "mistral", "openrouter"]),
});

/**
 * Revokes a user's BYOK API key for a model provider, reverting to platform default if available.
 */
export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = deleteKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid provider specified." }, { status: 400 });
  }

  try {
    const connector = await prisma.connector.findUnique({
      where: { slug: parsed.data.provider },
    });

    if (connector) {
      await prisma.userConnector.updateMany({
        where: {
          userId: session.user.id,
          connectorId: connector.id,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    }

    return NextResponse.json({ success: true, provider: parsed.data.provider });
  } catch (error) {
    console.error("[model-engine] DELETE failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Failed to revoke model credential." }, { status: 500 });
  }
}
