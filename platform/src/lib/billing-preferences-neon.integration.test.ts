import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

test("billing quota-warning preference persists on the explicitly selected temporary Neon database", {
  skip: process.env.SKILLOS_BILLING_PREFERENCES_E2E !== "1",
}, async () => {
  const envModule = await import("@next/env") as unknown as {
    default?: { loadEnvConfig: (cwd: string, dev?: boolean, logger?: { info: () => void; error: () => void }) => unknown };
    loadEnvConfig?: (cwd: string, dev?: boolean, logger?: { info: () => void; error: () => void }) => unknown;
  };
  const loadEnvConfig = envModule.loadEnvConfig ?? envModule.default?.loadEnvConfig;
  assert.ok(loadEnvConfig, "Next.js environment loader is available.");
  loadEnvConfig(process.cwd(), false, { info: () => {}, error: () => {} });

  assert.equal(process.env.SKILLOS_BILLING_PREFERENCES_E2E_TARGET, "temporary-neon");
  const pooledUrl = new URL(process.env.DATABASE_URL ?? "");
  const directUrl = new URL(process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "");
  assert.match(pooledUrl.hostname, /neon\.tech$/i, "temporary target must be a hosted Neon database.");
  assert.equal(directUrl.hostname.toLowerCase().replace("-pooler", ""), pooledUrl.hostname.toLowerCase().replace("-pooler", ""));
  assert.equal(directUrl.pathname, pooledUrl.pathname, "both Prisma URLs must select the same database.");

  const { PrismaClient } = await import("@prisma/client");
  const database = new PrismaClient({ datasourceUrl: directUrl.toString(), log: [] });
  const userId = `billing-preferences-e2e-${randomUUID()}`;
  let userCreated = false;

  try {
    await database.user.create({
      data: { id: userId, email: `${userId}@example.invalid`, name: "Disposable billing preferences E2E" },
    });
    userCreated = true;

    const enabledSettings = await database.userSettings.upsert({
      where: { userId },
      create: { userId, alertQuotas: true },
      update: { alertQuotas: true },
      select: { alertQuotas: true },
    });
    assert.equal(enabledSettings.alertQuotas, true);

    const disabledSettings = await database.userSettings.upsert({
      where: { userId },
      create: { userId, alertQuotas: false },
      update: { alertQuotas: false },
      select: { alertQuotas: true },
    });
    assert.equal(disabledSettings.alertQuotas, false);

    const persistedSettings = await database.userSettings.findUnique({ where: { userId }, select: { alertQuotas: true } });
    assert.deepEqual(persistedSettings, { alertQuotas: false });
  } finally {
    try {
      if (userCreated) {
        await database.userSettings.deleteMany({ where: { userId } });
        await database.user.delete({ where: { id: userId } });
        assert.equal(await database.user.findUnique({ where: { id: userId }, select: { id: true } }), null);
      }
    } finally {
      await database.$disconnect();
    }
  }
});
