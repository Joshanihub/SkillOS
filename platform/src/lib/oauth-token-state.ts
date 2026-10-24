import type { Prisma } from "@prisma/client";
import { OAUTH_ACCESS_TOKEN_TTL_SECONDS } from "@/lib/oauth-security";

export interface OAuthTokenFamilyRevocationInput {
  familyId: string;
  clientId: string;
  userId: string;
  now: Date;
}

/** Revoke refresh descendants and block still-live access JWTs from one grant. */
export async function revokeOAuthTokenFamily(
  transaction: Prisma.TransactionClient,
  input: OAuthTokenFamilyRevocationInput,
): Promise<void> {
  await transaction.oAuthAccessTokenRevocation.deleteMany({
    where: { expiresAt: { lte: input.now } },
  });
  await transaction.oAuthRefreshToken.updateMany({
    where: { familyId: input.familyId, clientId: input.clientId, revokedAt: null },
    data: { revokedAt: input.now },
  });

  const expiresAt = new Date(input.now.getTime() + OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000);
  await transaction.oAuthAccessTokenRevocation.upsert({
    where: { jti: `family:${input.familyId}` },
    create: {
      jti: `family:${input.familyId}`,
      familyId: input.familyId,
      clientId: input.clientId,
      userId: input.userId,
      expiresAt,
      revokedAt: input.now,
    },
    update: { expiresAt, revokedAt: input.now },
  });
}
