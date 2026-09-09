import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptConnectorConfig } from "@/lib/connector-crypto";
import { ModelEngine, ProviderData } from "./ModelEngine";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Model Engine | SkillOS",
  description: "Multi-provider resilience, automated capacity failover, and Bring-Your-Own-Key (BYOK) model management.",
};

const SUPPORTED_PROVIDERS = [
  {
    slug: "anthropic" as const,
    name: "Anthropic",
    defaultModel: "claude-3-5-sonnet-20241022",
    description: "Primary reasoning & SDS-compliant skill execution engine.",
    envKey: "ANTHROPIC_API_KEY",
    priority: 1,
    contextWindow: "200K",
    bestFor: "Architecture, Complex Logic & Code Generation",
  },
  {
    slug: "gemini" as const,
    name: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    description: "Ultra-fast execution and massive context window.",
    envKey: "GEMINI_API_KEY",
    priority: 2,
    contextWindow: "1M+",
    bestFor: "High-Throughput, Low-Latency & Multimodal Context",
  },
  {
    slug: "openai" as const,
    name: "OpenAI",
    defaultModel: "gpt-4o-mini",
    description: "Independent evaluation grading and structured JSON execution.",
    envKey: "OPENAI_API_KEY",
    priority: 3,
    contextWindow: "128K",
    bestFor: "Independent Evaluation & Structured Outputs",
  },
  {
    slug: "mistral" as const,
    name: "Mistral AI",
    defaultModel: "mistral-large-latest",
    description: "European sovereign AI infrastructure with strong open-weights lineage.",
    envKey: "MISTRAL_API_KEY",
    priority: 4,
    contextWindow: "128K",
    bestFor: "European Data Residency & Sovereign Workloads",
  },
  {
    slug: "openrouter" as const,
    name: "OpenRouter",
    defaultModel: "anthropic/claude-3.5-sonnet",
    description: "Universal model router with high concurrency and diverse fallbacks.",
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
