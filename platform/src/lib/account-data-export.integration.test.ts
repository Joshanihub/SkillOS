import assert from "node:assert/strict";
import { test } from "node:test";
import { prisma } from "./prisma";
import { buildAccountDataExport } from "./account-data-export";

test("account export reads real owner data without exporting API-key hashes", { skip: !process.env.DATABASE_URL ? "DATABASE_URL is not configured" : false }, async () => {
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const user = await prisma.user.create({
    data: {
      name: "Account export integration user",
      email: `account-export-${suffix}@example.invalid`,
      role: "user",
      accountStatus: "active",
    },
  });

  try {
    await prisma.apiKey.create({
      data: {
        userId: user.id,
        name: "integration key",
        keyHash: `hash-${suffix}`,
        keyPrefix: "sk-os_test",
        scope: "read_only",
      },
    });

    const exportData = await buildAccountDataExport(user.id);
    assert.ok(exportData);
    assert.equal(exportData.account.email, user.email);
    assert.deepEqual((exportData.data.apiKeys as Array<Record<string, unknown>>)[0], {
      id: (exportData.data.apiKeys as Array<Record<string, unknown>>)[0].id,
      name: "integration key",
      keyPrefix: "sk-os_test",
      scope: "read_only",
      lastUsedAt: null,
      expiresAt: null,
      revokedAt: null,
      createdAt: (exportData.data.apiKeys as Array<Record<string, unknown>>)[0].createdAt,
    });
    assert.doesNotMatch(JSON.stringify(exportData), new RegExp(`hash-${suffix}`));
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
  }
});
