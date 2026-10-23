import "server-only";
import { prisma } from "../prisma";
import { decryptConnectorConfig } from "../connector-crypto";
import { getModelAdapter, type ModelAdapter } from "./index";

export interface UserModelAdapterDependencies {
  findUserConnector(userId: string, provider: string): Promise<{ encryptedConfig: string } | null>;
  decryptConnectorConfig(payload: string): Record<string, string>;
  resolveModelAdapter: typeof getModelAdapter;
}

const productionDependencies: UserModelAdapterDependencies = {
  findUserConnector: (userId, provider) => prisma.userConnector.findFirst({
    where: {
      userId,
      connector: { slug: provider.toLowerCase(), category: "AI Models" },
      revokedAt: null,
    },
    select: { encryptedConfig: true },
  }),
  decryptConnectorConfig,
  resolveModelAdapter: getModelAdapter,
};

/**
 * Resolves a model adapter for an authenticated user, automatically injecting their
 * encrypted BYOK API key if one is stored in their UserConnector profile.
 * Uses a saved personal key when present. Missing credentials resolve to the selected
 * platform provider; storage or decryption failures stop execution instead of rerouting.
 */
export async function getUserModelAdapter(
  userId: string,
  preferredProvider?: string,
  modelOverride?: string,
  dependencies: UserModelAdapterDependencies = productionDependencies,
): Promise<ModelAdapter> {
  if (preferredProvider && preferredProvider !== "resilient") {
    let userConnector: { encryptedConfig: string } | null;
    try {
      userConnector = await dependencies.findUserConnector(userId, preferredProvider);
    } catch (err) {
      console.error(`[user-adapter] Credential lookup failed provider=${preferredProvider} reason=${err instanceof Error ? err.name : "unknown"}`);
      throw new UserModelCredentialUnavailableError(preferredProvider, "lookup");
    }

    if (userConnector) {
      try {
        const decrypted = dependencies.decryptConnectorConfig(userConnector.encryptedConfig);
        if (!decrypted.secret) {
          throw new Error("Credential payload is missing its secret.");
        }
        return dependencies.resolveModelAdapter(preferredProvider, modelOverride, decrypted.secret);
      } catch (err) {
        console.error(`[user-adapter] Credential load failed provider=${preferredProvider} reason=${err instanceof Error ? err.name : "unknown"}`);
        throw new UserModelCredentialUnavailableError(preferredProvider, "decrypt");
      }
    }
  }

  return dependencies.resolveModelAdapter(preferredProvider, modelOverride);
}

export class UserModelCredentialUnavailableError extends Error {
  constructor(provider: string, stage: "lookup" | "decrypt") {
    super(`The saved ${provider} credential could not be ${stage === "lookup" ? "loaded" : "decrypted"}. Restore credential storage before retrying.`);
    this.name = "UserModelCredentialUnavailableError";
  }
}
