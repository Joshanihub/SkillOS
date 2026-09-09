import "server-only";
import { prisma } from "../prisma";
import { decryptConnectorConfig } from "../connector-crypto";
import { getModelAdapter, type ModelAdapter } from "./index";

/**
 * Resolves a model adapter for an authenticated user, automatically injecting their
 * encrypted BYOK API key if one is stored in their UserConnector profile.
 * Falls back cleanly to platform defaults or resilient fallback chain.
 */
export async function getUserModelAdapter(
  userId: string,
  preferredProvider?: string,
  modelOverride?: string
): Promise<ModelAdapter> {
  if (preferredProvider && preferredProvider !== "mock" && preferredProvider !== "resilient") {
    try {
      const userConnector = await prisma.userConnector.findFirst({
        where: {
          userId,
          connector: { slug: preferredProvider.toLowerCase(), category: "AI Models" },
          revokedAt: null,
        },
      });

      if (userConnector) {
        const decrypted = decryptConnectorConfig(userConnector.encryptedConfig);
        if (decrypted.secret) {
          return getModelAdapter(preferredProvider, modelOverride, decrypted.secret);
        }
      }
    } catch (err) {
      console.warn(`[user-adapter] Failed to load BYOK key for user ${userId} and provider ${preferredProvider}:`, err);
    }
  }

  return getModelAdapter(preferredProvider, modelOverride);
}
