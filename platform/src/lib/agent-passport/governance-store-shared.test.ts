import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getConsortiumGovernanceReadiness,
  loadTrusteeSnapshot,
  countEligibleCurrentVotes,
  fingerprintPublicKey,
  type GovernanceDatabase,
} from "./governance-store-shared";

const validPublicKey = "12".repeat(32);

function fakeDatabase(params: {
  policy?: Record<string, unknown> | null;
  trustees?: Array<{ did: string; publicKeyHex: string }>;
  storeProbeError?: Error;
} = {}): GovernanceDatabase {
  const defaultPolicy = {
    consortiumId: "consortium-test",
    totalTrustees: 2,
    activationThreshold: 2,
    deactivationThreshold: 1,
    requireHardwareSigners: false,
    requireQuantumResistance: false,
    quantumPosture: "CLASSICAL",
  };
  const policy = params.policy === null
    ? null
    : { ...defaultPolicy, ...params.policy };
  const database = {
    consortiumPolicy: {
      findUnique: async () => policy,
    },
    consortiumTrustee: {
      findMany: async () => params.trustees ?? [
        { did: "did:web:one.example", publicKeyHex: validPublicKey },
        { did: "did:web:two.example", publicKeyHex: "34".repeat(32) },
      ],
    },
    agentKillSwitchOrder: {
      findFirst: async () => {
        if (params.storeProbeError) throw params.storeProbeError;
        return null;
      },
    },
    agentGovernanceQuorumProposal: {
      findFirst: async () => null,
    },
  };
  return database as unknown as GovernanceDatabase;
}

test("governance readiness is true only when policy, trustee count, and durable stores are usable", async () => {
  const readiness = await getConsortiumGovernanceReadiness(fakeDatabase(), "consortium-test");

  assert.deepEqual(readiness, {
    available: true,
    activeTrusteeCount: 2,
    requiredTrusteeCount: 2,
    activationThreshold: 2,
    deactivationThreshold: 1,
    reason: "ready",
  });
});

test("governance readiness stays false when fewer verified active trustees than policy requires exist", async () => {
  const readiness = await getConsortiumGovernanceReadiness(fakeDatabase({
    trustees: [{ did: "did:web:one.example", publicKeyHex: validPublicKey }],
  }), "consortium-test");

  assert.equal(readiness.available, false);
  assert.equal(readiness.activeTrusteeCount, 1);
  assert.equal(readiness.reason, "trustee_quorum_incomplete");
});

test("governance readiness and quorum snapshots count distinct registered keys, not duplicate trustee aliases", async () => {
  const duplicateTrustees = [
    { did: "did:web:one.example", publicKeyHex: validPublicKey },
    { did: "did:web:alias.example", publicKeyHex: validPublicKey },
  ];
  const database = fakeDatabase({ trustees: duplicateTrustees });
  const readiness = await getConsortiumGovernanceReadiness(database, "consortium-test");

  assert.equal(readiness.available, false);
  assert.equal(readiness.activeTrusteeCount, 1);
  assert.equal(readiness.reason, "trustee_quorum_incomplete");
  await assert.rejects(loadTrusteeSnapshot(database, "consortium-test", "activation"), /duplicate public keys/i);
});

test("eligible vote counting prevents one registered key from satisfying multiple trustee seats", () => {
  const fingerprint = fingerprintPublicKey(validPublicKey);
  const count = countEligibleCurrentVotes({
    votes: [
      { trusteeDid: "did:web:one.example", publicKeyFingerprint: fingerprint },
      { trusteeDid: "did:web:alias.example", publicKeyFingerprint: fingerprint },
    ],
    currentlyActiveTrustees: [
      { did: "did:web:one.example", publicKeyHex: validPublicKey, expiresAt: 2_100_000_000 },
      { did: "did:web:alias.example", publicKeyHex: validPublicKey, expiresAt: 2_100_000_000 },
    ],
    eligibleTrusteeDids: ["did:web:one.example", "did:web:alias.example"],
  });

  assert.equal(count, 1);
});

test("governance readiness rejects missing and structurally invalid policies", async () => {
  const missingPolicy = await getConsortiumGovernanceReadiness(fakeDatabase({ policy: null }), "consortium-test");
  const invalidPolicy = await getConsortiumGovernanceReadiness(fakeDatabase({
    policy: { consortiumId: "consortium-test", totalTrustees: 2, activationThreshold: 3, deactivationThreshold: 1 },
  }), "consortium-test");

  assert.equal(missingPolicy.available, false);
  assert.equal(missingPolicy.reason, "policy_missing");
  assert.equal(invalidPolicy.available, false);
  assert.equal(invalidPolicy.reason, "invalid_policy");
});

test("governance readiness reports unavailable storage without claiming quorum capability", async () => {
  const readiness = await getConsortiumGovernanceReadiness(fakeDatabase({ storeProbeError: new Error("missing migration") }), "consortium-test");

  assert.equal(readiness.available, false);
  assert.equal(readiness.activeTrusteeCount, 0);
  assert.equal(readiness.reason, "storage_unavailable");
});

test("hardware and post-quantum requirements remain persisted but cannot falsely authorize Ed25519-only quorum", async () => {
  const hardwarePolicyDatabase = fakeDatabase({ policy: { requireHardwareSigners: true } });
  const pqcPolicyDatabase = fakeDatabase({ policy: { requireQuantumResistance: true, quantumPosture: "HYBRID_TRANSITIONAL" } });
  const hardwareReadiness = await getConsortiumGovernanceReadiness(hardwarePolicyDatabase, "consortium-test");
  const pqcReadiness = await getConsortiumGovernanceReadiness(pqcPolicyDatabase, "consortium-test");

  assert.equal(hardwareReadiness.available, false);
  assert.equal(hardwareReadiness.reason, "unsupported_crypto_policy");
  assert.equal(pqcReadiness.available, false);
  assert.equal(pqcReadiness.reason, "unsupported_crypto_policy");
  await assert.rejects(loadTrusteeSnapshot(hardwarePolicyDatabase, "consortium-test", "activation"), /hardware-backed trustee keys/i);
  await assert.rejects(loadTrusteeSnapshot(pqcPolicyDatabase, "consortium-test", "activation"), /hybrid or post-quantum/i);
});
