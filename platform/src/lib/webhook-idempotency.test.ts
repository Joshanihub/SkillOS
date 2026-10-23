import assert from "node:assert/strict";
import test from "node:test";
import {
  runWebhookEvent,
  WEBHOOK_PROCESSING_LEASE_MS,
  type BillingWebhookProvider,
  type WebhookLedgerClaim,
  type WebhookLedgerSnapshot,
  type WebhookLedgerStore,
} from "./webhook-idempotency";

interface FakeLedgerRecord extends WebhookLedgerSnapshot {
  claimToken: string;
  attempts: number;
}

class FakeWebhookLedger implements WebhookLedgerStore {
  readonly records = new Map<string, FakeLedgerRecord>();

  private key(provider: BillingWebhookProvider, eventId: string): string {
    return `${provider}:${eventId}`;
  }

  async createClaim(claim: WebhookLedgerClaim): Promise<boolean> {
    const key = this.key(claim.provider, claim.eventId);
    if (this.records.has(key)) return false;
    this.records.set(key, {
      status: "PROCESSING",
      leaseExpiresAt: claim.leaseExpiresAt,
      claimToken: claim.claimToken,
      attempts: 1,
    });
    return true;
  }

  async find(provider: BillingWebhookProvider, eventId: string): Promise<WebhookLedgerSnapshot | null> {
    const record = this.records.get(this.key(provider, eventId));
    return record ? { status: record.status, leaseExpiresAt: record.leaseExpiresAt } : null;
  }

  async reclaim(claim: WebhookLedgerClaim): Promise<boolean> {
    const record = this.records.get(this.key(claim.provider, claim.eventId));
    if (!record) return false;
    const expired = record.status === "FAILED" || record.leaseExpiresAt === null ||
      record.leaseExpiresAt.getTime() <= claim.now.getTime();
    if (!expired) return false;
    record.status = "PROCESSING";
    record.leaseExpiresAt = claim.leaseExpiresAt;
    record.claimToken = claim.claimToken;
    record.attempts += 1;
    return true;
  }

  async complete(claim: WebhookLedgerClaim): Promise<boolean> {
    const record = this.records.get(this.key(claim.provider, claim.eventId));
    if (!record || record.status !== "PROCESSING" || record.claimToken !== claim.claimToken) return false;
    record.status = "COMPLETED";
    record.leaseExpiresAt = null;
    return true;
  }

  async fail(claim: WebhookLedgerClaim): Promise<boolean> {
    const record = this.records.get(this.key(claim.provider, claim.eventId));
    if (!record || record.status !== "PROCESSING" || record.claimToken !== claim.claimToken) return false;
    record.status = "FAILED";
    record.leaseExpiresAt = null;
    return true;
  }
}

test("a completed event is acknowledged as duplicate without rerunning its handler", async () => {
  const ledger = new FakeWebhookLedger();
  let handlerCalls = 0;
  const first = await runWebhookEvent("stripe", "evt_1", async () => {
    handlerCalls += 1;
    return new Response(null, { status: 200 });
  }, ledger);
  const second = await runWebhookEvent("stripe", "evt_1", async () => {
    handlerCalls += 1;
    return new Response(null, { status: 200 });
  }, ledger);

  assert.equal(first.kind, "response");
  assert.deepEqual(second, { kind: "duplicate" });
  assert.equal(handlerCalls, 1);
  assert.equal(ledger.records.get("stripe:evt_1")?.status, "COMPLETED");
});

test("a non-2xx handler response releases the claim so a provider retry can run", async () => {
  const ledger = new FakeWebhookLedger();
  const first = await runWebhookEvent("paystack", "payload-digest", async () =>
    new Response(null, { status: 500 }), ledger);
  const second = await runWebhookEvent("paystack", "payload-digest", async () =>
    new Response(null, { status: 200 }), ledger);

  assert.equal(first.kind, "response");
  assert.equal(second.kind, "response");
  assert.equal(ledger.records.get("paystack:payload-digest")?.status, "COMPLETED");
  assert.equal(ledger.records.get("paystack:payload-digest")?.attempts, 2);
});

test("a concurrent duplicate receives an in-progress result instead of a false success", async () => {
  const ledger = new FakeWebhookLedger();
  const now = new Date();
  ledger.records.set("stripe:evt_busy", {
    status: "PROCESSING",
    leaseExpiresAt: new Date(now.getTime() + 60_000),
    claimToken: "active-worker",
    attempts: 1,
  });
  const result = await runWebhookEvent("stripe", "evt_busy", async () =>
    new Response(null, { status: 200 }), ledger, now);

  assert.deepEqual(result, { kind: "in_progress" });
  assert.equal(ledger.records.get("stripe:evt_busy")?.attempts, 1);
  assert.equal(WEBHOOK_PROCESSING_LEASE_MS, 120_000);
});

test("an expired claim can be reclaimed after a worker disappears", async () => {
  const ledger = new FakeWebhookLedger();
  const eventId = "evt_expired";
  ledger.records.set(`stripe:${eventId}`, {
    status: "PROCESSING",
    leaseExpiresAt: new Date("2026-10-21T00:00:00.000Z"),
    claimToken: "abandoned-worker",
    attempts: 1,
  });

  const result = await runWebhookEvent("stripe", eventId, async () =>
    new Response(null, { status: 204 }), ledger, new Date("2026-10-22T00:00:00.000Z"));

  assert.equal(result.kind, "response");
  assert.equal(ledger.records.get(`stripe:${eventId}`)?.status, "COMPLETED");
  assert.equal(ledger.records.get(`stripe:${eventId}`)?.attempts, 2);
});

test("a thrown handler records a retryable failure and rethrows", async () => {
  const ledger = new FakeWebhookLedger();
  await assert.rejects(
    runWebhookEvent("paystack", "evt_throws", async () => {
      throw new Error("provider lookup failed");
    }, ledger),
    /provider lookup failed/,
  );
  assert.equal(ledger.records.get("paystack:evt_throws")?.status, "FAILED");
});

test("empty event IDs are rejected before creating ledger state", async () => {
  const ledger = new FakeWebhookLedger();
  await assert.rejects(runWebhookEvent("stripe", "  ", async () => new Response(null), ledger), TypeError);
  assert.equal(ledger.records.size, 0);
});
