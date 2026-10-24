import type { Prisma } from "@prisma/client";

export type ApiKeyExpiry = Date | string | null | undefined;

/** Treat malformed timestamps as expired so corrupt cached state never grants access. */
export function isApiKeyExpired(expiresAt: ApiKeyExpiry, now = new Date()): boolean {
  if (expiresAt == null) return false;
  const expiryTime = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(expiresAt);
  return !Number.isFinite(expiryTime) || expiryTime <= now.getTime();
}

function activeApiKeyLifecycleWhere(now: Date): Pick<Prisma.ApiKeyWhereInput, "revokedAt" | "OR"> {
  return {
    revokedAt: null,
    OR: [
      { expiresAt: null },
      { expiresAt: { gt: now } },
    ],
  };
}

/** Shared definition used by API counts and the dashboard's active-key inventory. */
export function activeApiKeyWhere(userId: string, now = new Date()): Prisma.ApiKeyWhereInput {
  return { userId, ...activeApiKeyLifecycleWhere(now) };
}

/** Revalidate a cached credential in the same owner lookup used on every request. */
export function activeApiKeyUserWhere(userId: string, keyId: string, now = new Date()): Prisma.UserWhereInput {
  return {
    id: userId,
    apiKeys: {
      some: {
        id: keyId,
        ...activeApiKeyLifecycleWhere(now),
      },
    },
  };
}
