import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import { consumeEntitlement, DEFAULT_QUOTAS } from "./entitlements";

test("concurrent entitlement reservations never exceed the per-user daily quota", async (t) => {
  const policy = await prisma.rateLimitPolicy.findUnique({
    where: { plan_skillAccessLevel: { plan: "free", skillAccessLevel: "ordinary" } },
    select: { dailyQuota: true },
  });
  const dailyQuota = policy?.dailyQuota ?? DEFAULT_QUOTAS.free.ordinary;
  if (dailyQuota < 1 || dailyQuota > 200) {
    t.skip(`Configured free ordinary quota (${dailyQuota}) is not suitable for this bounded concurrency test.`);
    return;
  }

  const userId = `quota-test-${randomUUID()}`;
  await prisma.user.create({ data: { id: userId } });
  try {
    const settledAttempts = await Promise.allSettled(
      Array.from({ length: dailyQuota + 5 }, () => consumeEntitlement({
        userId,
        plan: "free",
        orgId: null,
        skillAccessLevel: "ordinary",
      })),
    );
    const rejectedAttempts = settledAttempts.filter((result) => result.status === "rejected");
    assert.deepEqual(rejectedAttempts, [], "quota reservations should settle without database errors");
    const attempts = settledAttempts.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);

    assert.equal(attempts.filter((result) => result.allowed).length, dailyQuota);
    assert.equal(attempts.filter((result) => result.reason === "rate_limit_exceeded").length, 5);

    const rows = await prisma.rateLimitUsage.findMany({
      where: { userId, orgId: null, skillAccessLevel: "ordinary" },
      select: { count: true },
    });
    assert.equal(rows.reduce((sum, row) => sum + row.count, 0), dailyQuota);
  } finally {
    await prisma.rateLimitUsage.deleteMany({ where: { userId } });
    await prisma.user.delete({ where: { id: userId } });
  }
});
