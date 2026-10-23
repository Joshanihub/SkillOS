import assert from "node:assert/strict";
import { test } from "node:test";
import {
  persistPolicyRecord,
  persistTrusteeEnrollmentTransaction,
  persistTrusteeRecord,
} from "./consortium-registry-store";
import { DEFAULT_CONSORTIUM_POLICY } from "./consortium-registry";

const trustee = {
  consortiumId: "consortium-test",
  did: "did:web:example.test:trustee-1",
  name: "Test Trustee",
  role: "Auditor",
  publicKeyHex: "aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabb",
  contactEmail: "trustee@example.test",
  expiresAt: 2_100_000_000,
};

const policy = {
  ...DEFAULT_CONSORTIUM_POLICY,
  consortiumId: "consortium-test",
  name: "Test Consortium",
  updatedBy: "test",
};

test("policy persistence rejects a missing database delegate", async () => {
  await assert.rejects(
    persistPolicyRecord({}, policy),
    /CONSORTIUM_POLICY_STORE_UNAVAILABLE/
  );
});

test("policy persistence writes the policy fields before cache code can run", async () => {
  let captured: Record<string, unknown> | undefined;
  await persistPolicyRecord({
    consortiumPolicy: {
      upsert: async (arguments_) => {
        captured = arguments_;
        return { consortiumId: policy.consortiumId };
      },
    },
  }, policy);

  assert.deepEqual(captured?.where, { consortiumId: policy.consortiumId });
  assert.equal((captured?.create as { name: string }).name, policy.name);
});

test("policy persistence does not convert a database error into success", async () => {
  await assert.rejects(
    persistPolicyRecord({
      consortiumPolicy: { upsert: async () => { throw new Error("database offline"); } },
    }, policy),
    /CONSORTIUM_POLICY_PERSIST_FAILED/
  );
});

test("trustee persistence rejects a missing database delegate instead of reporting success", async () => {
  await assert.rejects(
    persistTrusteeRecord({}, trustee),
    /CONSORTIUM_TRUSTEE_STORE_UNAVAILABLE/
  );
});

test("trustee persistence writes the record and its expiry as a bigint", async () => {
  let captured: Record<string, unknown> | undefined;
  await persistTrusteeRecord({
    consortiumTrustee: {
      upsert: async (arguments_) => {
        captured = arguments_;
        return { id: "trustee-record" };
      },
    },
  }, trustee);

  assert.equal(captured?.where && (captured.where as { consortiumId_did: { did: string } }).consortiumId_did.did, trustee.did);
  assert.equal((captured?.create as { expiresAt: bigint }).expiresAt, BigInt(trustee.expiresAt));
});

test("trustee persistence converts database failures into an actionable failure", async () => {
  await assert.rejects(
    persistTrusteeRecord({
      consortiumTrustee: { upsert: async () => { throw new Error("database offline"); } },
    }, trustee),
    /CONSORTIUM_TRUSTEE_PERSIST_FAILED/
  );
});

test("trustee roster and key writes share one transaction and roll back together", async () => {
  const committed: string[] = [];
  const staged: string[] = [];
  const transactionHost = {
    $transaction: async <T>(callback: (transaction: any) => Promise<T>): Promise<T> => {
      try {
        const result = await callback({
          consortiumPolicy: { upsert: async () => { staged.push("policy"); return {}; } },
          consortiumTrustee: {
            findUnique: async () => null,
            upsert: async () => { staged.push("trustee"); return {}; },
          },
        });
        committed.push(...staged);
        return result;
      } catch (error) {
        staged.length = 0;
        throw error;
      }
    },
  };

  await persistTrusteeEnrollmentTransaction(transactionHost, { policy, trustee });
  assert.deepEqual(committed, ["policy", "trustee"]);

  committed.length = 0;
  const failingTransactionHost = {
    $transaction: async <T>(callback: (transaction: any) => Promise<T>): Promise<T> => {
      try {
        const result = await callback({
          consortiumPolicy: { upsert: async () => { staged.push("policy"); return {}; } },
          consortiumTrustee: {
            findUnique: async () => null,
            upsert: async () => { throw new Error("trustee write failed"); },
          },
        });
        committed.push(...staged);
        return result;
      } catch (error) {
        staged.length = 0;
        throw error;
      }
    },
  };

  await assert.rejects(persistTrusteeEnrollmentTransaction(failingTransactionHost, { policy, trustee }));
  assert.deepEqual(committed, []);
});

test("resubmitting the same unexpired verified key preserves ACTIVE state", async () => {
  let persistedStatus: unknown;
  const transactionHost = {
    $transaction: async <T>(callback: (transaction: any) => Promise<T>): Promise<T> => callback({
      consortiumPolicy: { upsert: async () => ({}) },
      consortiumTrustee: {
        findUnique: async () => ({
          status: "ACTIVE",
          publicKeyHex: trustee.publicKeyHex,
          expiresAt: BigInt(trustee.expiresAt),
        }),
        upsert: async (arguments_: Record<string, any>) => {
          persistedStatus = arguments_.update.status;
          return {};
        },
      },
    }),
  };

  const status = await persistTrusteeEnrollmentTransaction(transactionHost, { policy, trustee });
  assert.equal(status, "ACTIVE");
  assert.equal(persistedStatus, "ACTIVE");
});
