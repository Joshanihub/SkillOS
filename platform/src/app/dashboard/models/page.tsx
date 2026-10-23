import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptConnectorConfig } from "@/lib/connector-crypto";
import { MODEL_PROVIDER_CATALOG } from "@/lib/model-provider-catalog";
import { ModelEngine, ProviderData } from "./ModelEngine";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Model credentials | SkillOS Labs Inc",
  description: "View configured model credentials and manage a personal provider key.",
};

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

  const userKeysMap = new Map<string, { maskedKey: string; connectedAt: string }>();
  const unreadableProviderSlugs = new Set<string>();
  let credentialLoadError = false;
  let credentialStorageUnavailable = false;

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
        if (typeof decrypted.secret !== "string" || decrypted.secret.length === 0) {
          throw new Error("Credential payload has no secret.");
        }
        userKeysMap.set(uc.connector.slug, {
          maskedKey: maskKey(decrypted.secret),
          connectedAt: uc.connectedAt.toISOString(),
        });
      } catch (err) {
        console.error(`[models-page] Credential read failed for provider=${uc.connector.slug} stage=decrypt reason=${err instanceof Error ? err.name : "unknown"}`);
        credentialLoadError = true;
        unreadableProviderSlugs.add(uc.connector.slug);
      }
    }
  } catch (error) {
    console.error(`[models-page] Credential read failed stage=database reason=${error instanceof Error ? error.name : "unknown"}`);
    credentialLoadError = true;
    credentialStorageUnavailable = true;
  }

  const initialProviders: ProviderData[] = MODEL_PROVIDER_CATALOG.map((p) => {
    const platformConfigured = Boolean(process.env[p.envKey]);
    const userKey = userKeysMap.get(p.slug);

    return {
      slug: p.slug,
      name: p.name,
      platformConfigured,
      byokConfigured: Boolean(userKey),
      maskedKey: userKey?.maskedKey ?? null,
      connectedAt: userKey?.connectedAt ?? null,
      status: userKey ? "byok" : platformConfigured ? "platform" : "unconfigured",
      credentialStatusKnown: !credentialStorageUnavailable && !unreadableProviderSlugs.has(p.slug),
    };
  });

  return <ModelEngine initialProviders={initialProviders} credentialLoadError={credentialLoadError} />;
}
