import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { prisma } from "@/lib/prisma";
import { activeOAuthTokenUserWhere } from "@/lib/oauth-security";
import { revokeOAuthTokenFamily } from "@/lib/oauth-token-state";

const runPostgresIntegration = process.env.SKILLOS_OAUTH_DATABASE_E2E === "1";

test("OAuth migration persists token revocation and revokes refresh descendants", { skip: !runPostgresIntegration }, async () => {
  const suffix = randomUUID().replaceAll("-", "");
  const userId = `oauth_e2e_user_${suffix}`;
  const clientId = `oauth_e2e_client_${suffix}`;
  const familyId = `oauth_e2e_family_${suffix}`;
  const refreshTokenValue = `oauth_e2e_refresh_${suffix}`;

  try {
    await prisma.user.create({ data: { id: userId } });
    await prisma.oAuthClient.create({
      data: {
        clientId,
        clientSecret: null,
        clientName: "OAuth database integration",
        redirectUris: JSON.stringify(["https://client.example/callback"]),
        grantTypes: JSON.stringify(["authorization_code", "refresh_token"]),
        responseTypes: JSON.stringify(["code"]),
        scopes: "mcp:read",
      },
    });
    await prisma.oAuthRefreshToken.create({
      data: {
        token: refreshTokenValue,
        clientId,
        userId,
        familyId,
        scope: "mcp:read",
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const beforeRevocation = await prisma.user.findFirst({
      where: activeOAuthTokenUserWhere({ userId, familyId }),
      select: { id: true },
    });
    assert.deepEqual(beforeRevocation, { id: userId });

    await prisma.$transaction((transaction) => revokeOAuthTokenFamily(transaction, {
      familyId,
      clientId,
      userId,
      now: new Date(),
    }));

    const [rotatingToken, activeUser] = await Promise.all([
      prisma.oAuthRefreshToken.findUnique({ where: { token: refreshTokenValue } }),
      prisma.user.findFirst({
        where: activeOAuthTokenUserWhere({ userId, jti: "oauth_e2e_access_jti", familyId }),
        select: { id: true },
      }),
    ]);
    assert.ok(rotatingToken?.revokedAt);
    assert.equal(activeUser, null);

    await prisma.oAuthAccessTokenRevocation.create({
      data: {
        jti: `oauth_e2e_access_jti_${suffix}`,
        clientId,
        userId,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const revokedAccessUser = await prisma.user.findFirst({
      where: activeOAuthTokenUserWhere({ userId, jti: `oauth_e2e_access_jti_${suffix}` }),
      select: { id: true },
    });
    assert.equal(revokedAccessUser, null);
  } finally {
    await prisma.oAuthAccessTokenRevocation.deleteMany({ where: { userId } });
    await prisma.oAuthRefreshToken.deleteMany({ where: { userId } });
    await prisma.oAuthClient.deleteMany({ where: { clientId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  }
});
