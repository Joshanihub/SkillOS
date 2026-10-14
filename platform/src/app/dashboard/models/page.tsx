import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptConnectorConfig } from "@/lib/connector-crypto";
import { ModelEngine, ProviderData } from "./ModelEngine";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Model Engine | SkillOS Labs Inc",
  description: "Multi-provider resilience, automated capacity failover, and Bring-Your-Own-Key (BYOK) model management.",
};

const SUPPORTED_PROVIDERS = [
  {
    slug: "anthropic" as const,
    name: "Anthropic",
    defaultModel: "claude-sonnet-5",
    description: "Primary SkillOS Labs Inc execution engine. Claude 3.7 Sonnet (hybrid reasoning), Claude 3.5 Sonnet, and Claude 3.5 Haiku. Prompt caching, MCP tool integration, and 1M context window.",
    envKey: "ANTHROPIC_API_KEY",
    priority: 1,
    contextWindow: "1M",
    bestFor: "Architecture, Skill Execution & Complex Debugging",
  },
  {
    slug: "gemini" as const,
    name: "Google Gemini",
    defaultModel: "gemini-3.8-flash",
    description: "Fast failover provider and evaluation grader. Gemini 2.5 Flash / 3.8 Flash with built-in reasoning, ultra-low latency, and 1M context for knowledge ingestion.",
    envKey: "GEMINI_API_KEY",
    priority: 2,
    contextWindow: "1M",
    bestFor: "Fast Failover, Evaluation Grading & Knowledge Ingestion",
  },
  {
    slug: "openai" as const,
    name: "OpenAI",
    defaultModel: "gpt-5.4",
    description: "Independent cross-provider evaluation grader only (GPT-4o, o1, o3-mini, GPT-5.4). Eliminates correlated grader bias. Separate budget per MID v12 P9.",
    envKey: "OPENAI_API_KEY",
    priority: 3,
    contextWindow: "128K",
    bestFor: "Independent Skill Evaluation & Grading Only",
  },
  {
    slug: "mistral" as const,
    name: "Mistral AI",
    defaultModel: "mistral-large-3",
    description: "Mistral Large 3 — European sovereign AI for GDPR-regulated and data-residency workloads. Open-weights lineage, strong code and multilingual reasoning.",
    envKey: "MISTRAL_API_KEY",
    priority: 4,
    contextWindow: "128K",
    bestFor: "EU Data Residency & GDPR-Regulated Workloads",
  },
  {
    slug: "openrouter" as const,
    name: "OpenRouter",
    defaultModel: "anthropic/claude-sonnet-5",
    description: "Universal model router with high concurrency and diverse fallbacks across all supported frontier providers.",
    envKey: "OPENROUTER_API_KEY",
    priority: 5,
    contextWindow: "Dynamic",
    bestFor: "Emergency Capacity & Global Model Diversity",
  },
];


function maskKey(key: string): string {
  if (!key || key.length < 8) return "••••••••";
  const start = key.slice(0, 4);
  const end = key.slice(-4);
  return `${start}••••••••${end}`;
}

export default async function ModelsPage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?from=/dashboard/models");
  }

  const userKeysMap = new Map<string, { maskedKey: string; connectedAt: string; testedAt: string | null }>();

  try {
    const userConnectors = await prisma.userConnector.findMany({
      where: {
        userId: session.user.id,
        connector: { category: "AI Models" },
        revokedAt: null,
      },
      include: { connector: true },
    });

    for (const uc of userConnectors) {
      try {
        const decrypted = decryptConnectorConfig(uc.encryptedConfig);
        if (decrypted.secret) {
          userKeysMap.set(uc.connector.slug, {
            maskedKey: maskKey(decrypted.secret),
            connectedAt: uc.connectedAt.toISOString(),
            testedAt: uc.testedAt ? uc.testedAt.toISOString() : null,
          });
        }
      } catch (err) {
        console.warn(`[models-page] Failed to decrypt user connector ${uc.id}:`, err);
      }
    }
  } catch (error) {
    console.error("[models-page] Failed to read user connectors:", error instanceof Error ? error.message : "unknown");
  }

  const initialProviders: ProviderData[] = SUPPORTED_PROVIDERS.map((p) => {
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

  return <ModelEngine initialProviders={initialProviders} />;
}
