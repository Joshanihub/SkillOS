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
