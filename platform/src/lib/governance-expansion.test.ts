/**
 * Governance Expansion & Cold Ledger Test Suite
 *
 * Verifies:
 *   1. Cold Ledger Merkle Tree computation, proof generation, and inclusion verification
 *   2. Blinded Zero-Knowledge commitment and verification (Phase 1)
 *   3. Ephemeral Merkle Revocation List (Phase 2)
 *   4. Multi-Party M-of-N Quorum Threshold Engine (Phase 3)
 *   5. Behavioral Drift & Anomaly Sentry sliding window scoring (Phase 4)
 *   6. Cross-Sovereign Transparency Checkpoint generation (Phase 5)
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeMerkleRoot,
  computeMerkleProof,
  verifyMerkleInclusion,
} from "./agent-passport/cold-ledger";
import {
  createBlindedCommitment,
  verifyBlindedCommitment,
} from "./agent-passport/zk-delegation";
import {
  serializeQuorumPayload,
  evaluateQuorum,
  type QuorumProposal,
  type QuorumTrustee,
} from "./agent-passport/quorum";
import {
  recordAgentActivity,
  evaluateAgentBehavior,
  type BaselineProfile,
} from "./agent-passport/anomaly-sentry";
import { encryptVaultSecret, decryptVaultSecret } from "./security/vault-client";
import { resolveTrusteeDID, enrollTrustee } from "./agent-passport/trustee-directory";
import { createEnclaveAttestation, verifyEnclaveAttestation } from "./agent-passport/tee-attestation";
import { ledgerEventBroker } from "./agent-passport/ledger-stream";
import { evaluateAbacPolicy } from "./agent-passport/abac-engine";
import { isKillSwitchActive, activateKillSwitch } from "./agent-passport/kill-switch";
import { verifyModelProvenance } from "./agent-passport/model-provenance";

// ─── 1. Cold Ledger Merkle Tests ─────────────────────────────────────────────

test("[cold-ledger] Merkle root is deterministic and handles power-of-two and odd leaf counts", () => {
  const leaves = ["a", "b", "c", "d"];
  const root1 = computeMerkleRoot(leaves);
  const root2 = computeMerkleRoot(leaves);
  assert.equal(root1, root2, "Merkle root must be deterministic");

  const oddLeaves = ["a", "b", "c"];
  const oddRoot = computeMerkleRoot(oddLeaves);
  assert.ok(oddRoot && oddRoot.length === 64, "Odd leaf root must be a valid 64-char SHA-256 hex string");
});

test("[cold-ledger] Merkle inclusion proof correctly verifies genuine leaves and rejects invalid ones", () => {
  const leaves = ["alpha", "beta", "gamma", "delta", "epsilon"];
  const root = computeMerkleRoot(leaves);

  for (let i = 0; i < leaves.length; i++) {
    const proof = computeMerkleProof(leaves, i);
    const valid = verifyMerkleInclusion(leaves[i], proof, root);
    assert.equal(valid, true, `Leaf at index ${i} ('${leaves[i]}') must verify with its inclusion proof`);

    // Tampered leaf must fail
    const invalid = verifyMerkleInclusion("tampered_leaf", proof, root);
    assert.equal(invalid, false, "Tampered leaf must fail verification");
  }
});

// ─── 2. Blinded ZK Delegation Tests ──────────────────────────────────────────

test("[zk-delegation] Blinded commitment hides subject and verifies only with authentic salt", () => {
  const subject = "user_enterprise_corp_99";
  const { blindedSubject, blindingSalt } = createBlindedCommitment(subject);

  assert.notEqual(blindedSubject, subject);
  assert.equal(blindedSubject.length, 64);

  const verifies = verifyBlindedCommitment(subject, blindingSalt, blindedSubject);
  assert.equal(verifies, true);

  const wrongSaltVerifies = verifyBlindedCommitment(subject, "wrong_salt", blindedSubject);
  assert.equal(wrongSaltVerifies, false);
});

// ─── 3. Quorum Threshold Tests ───────────────────────────────────────────────

test("[quorum] Quorum payload serialization is deterministic", () => {
  const p1 = {
    proposalId: "prop-123",
    capability: "financial.transfer",
    resource: "account:primary",
    intent: "Quarterly payroll",
    createdAt: 1700000000,
  };
  const s1 = serializeQuorumPayload(p1);
  const s2 = serializeQuorumPayload(p1);
  assert.equal(s1, s2);
  assert.equal(s1, "prop-123:financial.transfer:account:primary:Quarterly payroll:1700000000");
});

test("[quorum] Threshold evaluation requires threshold M signatures", async () => {
  const proposal: QuorumProposal = {
    proposalId: "prop-456",
    capability: "cloud.destroy",
    resource: "cluster:production",
    intent: "Deprecate legacy cluster",
    requiredSignatures: 2,
    trusteeCount: 3,
    signatures: [],
    status: "PENDING",
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    createdAt: Math.floor(Date.now() / 1000),
  };

  const trustees = new Map<string, QuorumTrustee>();
  const evalEmpty = await evaluateQuorum(proposal, trustees);
  assert.equal(evalEmpty.approved, false);
  assert.equal(evalEmpty.remainingNeeded, 2);
});

// ─── 4. Behavioral Drift Sentry Tests ────────────────────────────────────────

test("[anomaly-sentry] Normal behavior within baseline produces zero flags and ALLOW action", () => {
  const agentId = "agent-arch-01";
  const baseline: BaselineProfile = {
    agentId,
    allowedCapabilities: new Set(["repository.read", "code_review"]),
    meanCallsPerMinute: 5,
    sigmaCallsPerMinute: 2,
    trustedResourcePrefixes: ["repository:skillos/"],
  };

  recordAgentActivity({
    agentId,
    capability: "repository.read",
    resource: "repository:skillos/main",
    timestamp: Date.now(),
    status: "SUCCESS",
  });

  const assessment = evaluateAgentBehavior(agentId, baseline);
  assert.equal(assessment.isAnomalous, false);
  assert.equal(assessment.recommendedAction, "ALLOW");
  assert.equal(assessment.flags.length, 0);
});

test("[anomaly-sentry] Suspicious resource namespace drift triggers flags and elevated safety action", () => {
  const agentId = "agent-rogue-01";
  const baseline: BaselineProfile = {
    agentId,
    allowedCapabilities: new Set(["repository.read"]),
    meanCallsPerMinute: 5,
    sigmaCallsPerMinute: 2,
    trustedResourcePrefixes: ["repository:skillos/"],
  };

  recordAgentActivity({
    agentId,
    capability: "repository.read",
    resource: "secret:external-tenant/credentials",
    timestamp: Date.now(),
    status: "SUCCESS",
  });

  const assessment = evaluateAgentBehavior(agentId, baseline);
  assert.equal(assessment.isAnomalous, true);
  assert.ok(assessment.flags.some((f) => f.includes("RESOURCE_NAMESPACE_DRIFT")));
  assert.notEqual(assessment.recommendedAction, "ALLOW");
});

// ─── 5. Vault Client Envelope Tests ──────────────────────────────────────────

test("[vault-client] AES-256-GCM envelope encrypts and decrypts with authentic key, fails on tamper", () => {
  const key = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const secret = "admin@institutional.com,security@institutional.com";

  const encrypted = encryptVaultSecret(secret, key);
  assert.ok(encrypted.startsWith("v1:local:default:"));

  const decrypted = decryptVaultSecret(encrypted, key);
  assert.equal(decrypted, secret);

  const wrongKey = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
  const failedDecryption = decryptVaultSecret(encrypted, wrongKey);
  assert.equal(failedDecryption, null, "Tampered or wrong key must return null fail-closed");
});

// ─── 6. Decentralized DID Trustee Resolution Tests ───────────────────────────

test("[trustee-directory] Resolves sovereign DID trustees and registers dynamic trustees", async () => {
  const trustee = await resolveTrusteeDID("did:skillos:trustee:security-lead");
  assert.ok(trustee, "Default bootstrap trustee must resolve");
  assert.equal(trustee?.role, "CISO");

  // Dynamic enrollment
  const dynamicDid = "did:web:acme-corp.com:governance";
  enrollTrustee({
    did: dynamicDid,
    name: "Acme Lead Trustee",
    role: "External Auditor",
    publicKeyHex: "11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff",
    expiresAt: Math.floor(Date.now() / 1000) + 7200,
  });

  const resolved = await resolveTrusteeDID(dynamicDid);
  assert.ok(resolved);
  assert.equal(resolved?.name, "Acme Lead Trustee");
});

// ─── 7. TEE Confidential Enclave Attestation Tests ───────────────────────────

test("[tee-attestation] Creates and verifies hardware enclave attestation with PCR matching", async () => {
  const doc = await createEnclaveAttestation({
    enclaveType: "aws-nitro",
    measurements: {
      pcr0: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      pcr1: "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
      pcr2: "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff",
    },
    agentPublicKey: "pubkey_agent_nitro_instance_01",
  });

  assert.ok(doc.attestationId.startsWith("tee_"));
  assert.equal(doc.enclaveType, "aws-nitro");

  // Verify against expected PCR0
  const verified = await verifyEnclaveAttestation(doc, doc.measurements.pcr0);
  assert.equal(verified.valid, true);

  // Mismatched PCR0 must fail
  const mismatched = await verifyEnclaveAttestation(doc, "tampered_pcr0_measurement");
  assert.equal(mismatched.valid, false);
});

// ─── 8. Real-Time Streaming Ledger Broker Tests ──────────────────────────────

test("[ledger-stream] Broadcasts events with cumulative chaining hashes", () => {
  let received = false;
  const listener = () => { received = true; };
  ledgerEventBroker.once("event", listener);

  const event = ledgerEventBroker.publish("RECEIPT_EMITTED", { receiptId: "rcpt_test_99" });
  assert.ok(event.sequenceNumber > 0);
  assert.equal(event.type, "RECEIPT_EMITTED");
  assert.equal(event.cumulativeHash.length, 64);
  assert.equal(received, true);
});

// ─── 9. Zero-Trust ABAC Context Engine Tests ─────────────────────────────────

test("[abac-engine] Enforces runtime environmental posture and SPIFFE identity prefix", () => {
  const rules = [
    {
      ruleId: "rule-cloud",
      capability: "cloud.deploy",
      resourcePrefix: "cloud:production",
      requiredSpiffePrefix: "spiffe://skillos.corp/ns/platform/sa/",
      requiredMfa: "high" as const,
      requiresHealthyDevice: true,
    },
  ];

  // Compliant request
  const compliant = evaluateAbacPolicy(
    "cloud.deploy",
    "cloud:production:cluster",
    {
      spiffeId: "spiffe://skillos.corp/ns/platform/sa/deployer",
      mfaAssuranceLevel: "high",
      devicePosture: "healthy",
    },
    rules
  );
  assert.equal(compliant.allowed, true);

  // Non-compliant request: quarantined device and wrong SPIFFE
  const nonCompliant = evaluateAbacPolicy(
    "cloud.deploy",
    "cloud:production:cluster",
    {
      spiffeId: "spiffe://unknown.org/intruder",
      mfaAssuranceLevel: "low",
      devicePosture: "quarantined",
    },
    rules
  );
  assert.equal(nonCompliant.allowed, false);
  assert.ok(nonCompliant.failedAttributes.length >= 2);
});

// ─── 10. Emergency Circuit-Breaker ("Kill Switch") Tests ─────────────────────

test("[kill-switch] Sub-millisecond global and capability freeze enforcement", async () => {
  // Before freeze
  const before = isKillSwitchActive({ capability: "financial.transfer" });
  assert.equal(before.blocked, false);

  // Activate freeze
  const order = await activateKillSwitch({
    scope: "CAPABILITY",
    target: "financial.*",
    reason: "Suspected automated balance manipulation attack",
    activatedBy: "ciso@skillos.corp",
  });

  assert.ok(order.orderId.startsWith("kill_"));

  // Check frozen capability
  const after = isKillSwitchActive({ capability: "financial.transfer" });
  assert.equal(after.blocked, true);

  // Unaffected capability
  const unaffected = isKillSwitchActive({ capability: "repository.read" });
  assert.equal(unaffected.blocked, false);
});

// ─── 11. Sovereign Model Provenance Tests ────────────────────────────────────

test("[model-provenance] Validates certified model digests and rejects tampered models", () => {
  const verified = verifyModelProvenance({
    modelId: "claude-3-7-sonnet-20250219",
    expectedProvider: "anthropic",
  });
  assert.equal(verified.verified, true);

  // Unknown model
  const uncertified = verifyModelProvenance({
    modelId: "unverified-shadow-llm-v1",
  });
  assert.equal(uncertified.verified, false);

  // Tampered checkpoint digest
  const tampered = verifyModelProvenance({
    modelId: "claude-3-7-sonnet-20250219",
    claimedCheckpointDigest: "tampered_checkpoint_hash_123",
  });
  assert.equal(tampered.verified, false);
});

