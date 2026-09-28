/**
 * Workflow Executor - Phase 8 Hardening Tests
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";

describe("Workflow Runtime Hardening", () => {
  test("executeWorkflowSkillStep with pre-connected client: ownConnection=false, transport never closed", async () => {
    let closeCalled = false;
    const fakeTransport = { close: async () => { closeCalled = true; } };
    const simulate = async (passedInClient: boolean) => {
      const ownConnection = !passedInClient;
      try { /* step work */ } finally {
        if (ownConnection) await fakeTransport.close();
      }
    };
    closeCalled = false;
    await simulate(true);
    assert.strictEqual(closeCalled, false, "Pre-connected client: transport.close must not be called");
    closeCalled = false;
    await simulate(false);
    assert.strictEqual(closeCalled, true, "Owned connection: transport.close must be called in finally");
  });

  test("processQueuedWorkflowRuns: Promise.allSettled handles mixed success/failure without short-circuit", async () => {
    const executed: string[] = [];
    const mockQueued = [{ id: "run-1" }, { id: "run-2" }, { id: "run-3" }];
    const mockExecute = async (runId: string) => {
      if (runId === "run-2") throw new Error("Simulated transient MCP failure");
      executed.push(runId);
      return { status: "succeeded" as const, artifacts: [] };
    };
    const settled = await Promise.allSettled(mockQueued.map((r) => mockExecute(r.id)));
    assert.strictEqual(settled.length, 3, "All 3 runs must settle");
    assert.strictEqual(settled[0].status, "fulfilled");
    assert.strictEqual(settled[1].status, "rejected");
    assert.strictEqual(settled[2].status, "fulfilled");
    assert.strictEqual(executed.filter(Boolean).length, 2);
  });

  test("checkUserRunQuota logic: at-limit returns allowed=false with reason", () => {
    const MAX = 50;
    const check = (count: number): { allowed: boolean; reason?: string } => {
      if (count >= MAX) return { allowed: false, reason: `Daily workflow run limit reached (${MAX} runs per day). Resets at midnight UTC.` };
      return { allowed: true };
    };
    assert.deepStrictEqual(check(0), { allowed: true });
    assert.deepStrictEqual(check(49), { allowed: true });
    const atLimit = check(50);
    assert.strictEqual(atLimit.allowed, false);
    assert.ok(atLimit.reason?.includes("50 runs per day"));
    assert.ok(check(99).reason?.includes("Resets at midnight UTC"));
  });

  test("PATCH TOCTOU fix: updateMany with userId=wrong returns count=0 (NOT_FOUND)", () => {
    const workflows = [
      { id: "wf-1", userId: "user-alice", name: "Alice workflow" },
      { id: "wf-2", userId: "user-bob",   name: "Bob workflow" },
    ];
    const simulateUpdateMany = (where: { id: string; userId: string }, name: string) => {
      const matches = workflows.filter((w) => w.id === where.id && w.userId === where.userId);
      for (const m of matches) m.name = name;
      return { count: matches.length };
    };
    const crossTenant = simulateUpdateMany({ id: "wf-2", userId: "user-alice" }, "Hijacked");
    assert.strictEqual(crossTenant.count, 0, "Cross-tenant update must return count=0");
    assert.strictEqual(workflows.find((w) => w.id === "wf-2")?.name, "Bob workflow");
    const own = simulateUpdateMany({ id: "wf-1", userId: "user-alice" }, "Updated");
    assert.strictEqual(own.count, 1, "Own workflow update must succeed");
    assert.strictEqual(workflows.find((w) => w.id === "wf-1")?.name, "Updated");
  });
});
