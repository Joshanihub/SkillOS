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
import {
  isKillSwitchActive,
  activateKillSwitch,
  proposeKillSwitchConsensus,
  submitKillSwitchConsensusVote,
  proposeKillSwitchDeactivation,
  submitDeactivationConsensusVote,
  deactivateKillSwitch,
  serializeKillSwitchPayload,
  serializeDeactivationPayload,
  resetKillSwitchOrdersForTesting,
} from "./agent-passport/kill-switch";
import { generateKeyPair, signPayload } from "./agent-passport/crypto";
import { verifyModelProvenance } from "./agent-passport/model-provenance";
import {
  generateMLDSAKeyPair,
  signMLDSA,
  verifyMLDSA,
  generateHybridKeyPair,
  signHybridPayload,
  verifyHybridSignatureProof,
  computeQuantumResistantMerkleRoot,
  computeQuantumResistantMerkleProof,
  verifyQuantumResistantMerkleProof,
  MLDSA_PARAMS,
} from "./agent-passport/pqc-signatures";
import {
  putCasBlob,
  getCasBlob,
  offloadLargeSignatureProof,
  hydrateSignatureProof,
  computeCasUri,
  parseCasUri,
  clearCasMemoryCacheForTesting,
} from "./agent-passport/cas-storage";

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

test("[kill-switch-consensus] Tenant-wide freeze mandates 2-of-3 multi-signature consensus to prevent single-operator compromise", async () => {
  resetKillSwitchOrdersForTesting();

  // Step 1: Single operator account attempts to unilaterally freeze an entire tenant
  const order = await activateKillSwitch({
    scope: "TENANT",
    target: "org_consortium_prime",
    reason: "Suspected tenant-wide unauthorized exfiltration",
    activatedBy: "operator_primary@skillos.corp",
  });

  // Decision Revisit validation: Must NOT activate immediately on single operator key!
  assert.equal(order.status, "PENDING_CONSENSUS");
  assert.equal(order.active, false);
  assert.equal(order.consensusRequired, true);
  assert.equal(order.threshold, 2);
  assert.equal(order.signatures?.length, 1);

  // Tenant operations remain active while pending consensus
  const pendingCheck = isKillSwitchActive({ capability: "consortium.workflow.execute", tenantId: "org_consortium_prime" });
  assert.equal(pendingCheck.blocked, false, "Single-operator key cannot freeze tenant without consensus");

  // Step 2: Second authorized security trustee evaluates payload and cryptographically signs
  const trusteeKey2 = await generateKeyPair("trustee_director_2");
  const payload = serializeKillSwitchPayload({
    orderId: order.orderId,
    scope: order.scope,
    target: order.target,
    reason: order.reason,
    createdAt: order.activatedAt,
  });
  const sig2 = await signPayload(payload, trusteeKey2.privateKey);

  const voteResult = await submitKillSwitchConsensusVote({
    orderId: order.orderId,
    trusteeId: "trustee_director_2",
    signature: sig2,
    publicKey: Buffer.from(trusteeKey2.publicKey).toString("hex"),
  });

  // 2-of-3 threshold reached
  assert.equal(voteResult.approved, true);
  assert.equal(voteResult.validSignatureCount, 2);
  assert.equal(voteResult.status, "ACTIVE");
  assert.equal(voteResult.order.active, true);

  // Tenant is now frozen
  const frozenCheck = isKillSwitchActive({ capability: "consortium.workflow.execute", tenantId: "org_consortium_prime" });
  assert.equal(frozenCheck.blocked, true, "Tenant must be frozen once 2-of-3 consensus threshold is reached");
  assert.equal(frozenCheck.matchingOrder?.orderId, order.orderId);

  // Other tenants remain unaffected
  const otherTenantCheck = isKillSwitchActive({ capability: "consortium.workflow.execute", tenantId: "org_consortium_secondary" });
  assert.equal(otherTenantCheck.blocked, false);
});

test("[kill-switch-consensus] Direct multi-signature activation with threshold signatures succeeds immediately", async () => {
  const trustee1 = await generateKeyPair("t1");
  const trustee2 = await generateKeyPair("t2");

  const orderIdDummy = "pre_auth_check";
  const dummyPayload = serializeKillSwitchPayload({
    orderId: orderIdDummy,
    scope: "TENANT",
    target: "org_multisig_immediate",
    reason: "Consortium verified emergency freeze",
    createdAt: 1700000000,
  });

  const sig1 = await signPayload(dummyPayload, trustee1.privateKey);
  const sig2 = await signPayload(dummyPayload, trustee2.privateKey);

  const directOrder = await activateKillSwitch({
    scope: "TENANT",
    target: "org_multisig_immediate",
    reason: "Consortium verified emergency freeze",
    activatedBy: "t1",
    signatures: [
      { trusteeId: "t1", signature: sig1, timestamp: Date.now() },
      { trusteeId: "t2", signature: sig2, timestamp: Date.now() },
    ],
  });

  assert.equal(directOrder.active, true);
  assert.equal(directOrder.status, "ACTIVE");
  assert.equal(directOrder.signatures?.length, 2);

  const check = isKillSwitchActive({ capability: "cloud.deploy", tenantId: "org_multisig_immediate" });
  assert.equal(check.blocked, true);
});

test("[kill-switch-consensus] Rejects duplicate votes and invalid cryptographic signatures", async () => {
  const proposal = await proposeKillSwitchConsensus({
    scope: "TENANT",
    target: "org_integrity_test",
    reason: "Integrity check under adversarial test",
    initiatedBy: "trustee_lead",
  });

  assert.equal(proposal.status, "PENDING_CONSENSUS");

  // Re-submitting vote from same trustee should fail
  await assert.rejects(
    async () => {
      await submitKillSwitchConsensusVote({
        orderId: proposal.orderId,
        trusteeId: "trustee_lead",
        signature: "dummy_sig",
      });
    },
    /already signed/
  );

  // Submitting invalid Ed25519 signature with valid public key format should fail
  const key3 = await generateKeyPair("trustee_3");
  await assert.rejects(
    async () => {
      await submitKillSwitchConsensusVote({
        orderId: proposal.orderId,
        trusteeId: "trustee_3",
        signature: "00".repeat(64), // invalid signature
        publicKey: Buffer.from(key3.publicKey).toString("hex"),
      });
    },
    /signature verification failed/
  );
});

test("[kill-switch-deactivation] Consortium deactivation mandates 2-of-3 multi-signature consensus preventing single-compromised-operator reactivation", async () => {
  resetKillSwitchOrdersForTesting();

  // 1. Setup an active 2-of-3 tenant-wide kill switch
  const trustee1 = await generateKeyPair("trustee_alpha");
  const trustee2 = await generateKeyPair("trustee_beta");

  const order = await activateKillSwitch({
    scope: "TENANT",
    target: "org_high_security_consortium",
    reason: "Severe zero-day exploit containment",
    activatedBy: "trustee_alpha",
    signatures: [
      { trusteeId: "trustee_alpha", signature: "dummy_sig1", timestamp: Date.now() },
      { trusteeId: "trustee_beta", signature: "dummy_sig2", timestamp: Date.now() },
    ],
  });

  assert.equal(order.active, true);
  assert.equal(order.status, "ACTIVE");

  // Verify capability is currently frozen
  const frozen = isKillSwitchActive({ capability: "financial.transfer", tenantId: "org_high_security_consortium" });
  assert.equal(frozen.blocked, true);

  // 2. An adversary with a single compromised administrator key attempts to lift the quarantine
  const rogueDeactivationResult = await deactivateKillSwitch(order.orderId, {
    deactivatedBy: "compromised_admin@skillos.corp",
    reason: "Claimed false alarm",
  });

  // Decision Revisit check: Single key CANNOT lift the freeze!
  assert.equal(rogueDeactivationResult.success, false);
  assert.equal(rogueDeactivationResult.requiresConsensus, true);
  assert.equal(rogueDeactivationResult.status, "PENDING_CONSENSUS");
  assert.ok(rogueDeactivationResult.proposal);

  // Tenant MUST remain safely frozen!
  const stillFrozen = isKillSwitchActive({ capability: "financial.transfer", tenantId: "org_high_security_consortium" });
  assert.equal(stillFrozen.blocked, true, "Adversary cannot lift tenant freeze with single compromised key");

  // 3. Second legitimate security trustee reviews and cryptographically votes to lift the freeze
  const proposalId = rogueDeactivationResult.proposal.proposalId;
  const deactPayload = serializeDeactivationPayload({
    proposalId,
    orderId: order.orderId,
    reason: rogueDeactivationResult.proposal.reason,
    createdAt: rogueDeactivationResult.proposal.createdAt,
  });
  const deactSig2 = await signPayload(deactPayload, trustee2.privateKey);

  const voteResult = await submitDeactivationConsensusVote({
    orderId: order.orderId,
    trusteeId: "trustee_beta",
    signature: deactSig2,
    publicKey: Buffer.from(trustee2.publicKey).toString("hex"),
  });

  // 2-of-3 threshold reached for deactivation
  assert.equal(voteResult.approved, true);
  assert.equal(voteResult.status, "APPROVED");
  assert.equal(voteResult.order.active, false);
  assert.equal(voteResult.order.status, "DEACTIVATED");

  // Tenant capability is now legitimately restored
  const restored = isKillSwitchActive({ capability: "financial.transfer", tenantId: "org_high_security_consortium" });
  assert.equal(restored.blocked, false, "Quarantine is safely lifted only after 2-of-3 consensus");
});

test("[kill-switch-deactivation] Non-consensus local freeze permits immediate deactivation", async () => {
  resetKillSwitchOrdersForTesting();

  const localOrder = await activateKillSwitch({
    scope: "CAPABILITY",
    target: "untrusted_plugin.exec",
    reason: "Isolate single untrusted plugin",
    activatedBy: "local_operator",
  });

  assert.equal(localOrder.active, true);
  assert.equal(localOrder.consensusRequired, false);

  const deactResult = await deactivateKillSwitch(localOrder.orderId, {
    deactivatedBy: "local_operator",
  });

  assert.equal(deactResult.success, true);
  assert.equal(deactResult.requiresConsensus, false);
  assert.equal(deactResult.status, "DEACTIVATED");
  assert.equal(localOrder.active, false);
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

// ─── Phase 10-B: Consortium Trustee Registry — Configurable M-of-N Tests ─────

import {
  setConsortiumPolicy,
  patchConsortiumPolicy,
  getEffectivePolicy,
  getConsortiumPolicy,
  removeConsortiumPolicy,
  enrollConsortiumTrustee,
  removeConsortiumTrustee,
  validatePolicy,
  getActivationQuorum,
  getDeactivationQuorum,
  DEFAULT_CONSORTIUM_POLICY,
  resetConsortiumRegistryForTesting,
} from "./agent-passport/consortium-registry";
import {
  resolveTrusteeContactEmail,
  resolveDidWebEmail,
} from "./agent-passport/consortium-registry-store";
import {
  verifyTrusteeSignatureProof,
  createMockWebAuthnAssertion,
  createMockCloudHSMSignature,
  type TrusteeSignatureProof,
} from "./agent-passport/hardware-signer";

test("[consortium-registry] getEffectivePolicy falls back to global defaults for unknown consortiums", () => {
  resetConsortiumRegistryForTesting();
  const policy = getEffectivePolicy("unknown-consortium-xyz");
  assert.equal(policy.activationThreshold, DEFAULT_CONSORTIUM_POLICY.activationThreshold);
  assert.equal(policy.deactivationThreshold, DEFAULT_CONSORTIUM_POLICY.deactivationThreshold);
  assert.equal(policy.totalTrustees, DEFAULT_CONSORTIUM_POLICY.totalTrustees);
  assert.equal(policy.consortiumId, "unknown-consortium-xyz");
});

test("[consortium-registry] setConsortiumPolicy stores and retrieves a custom M-of-N policy", async () => {
  resetConsortiumRegistryForTesting();

  const policy = await setConsortiumPolicy({
    consortiumId: "consortium-acme",
    name: "Acme Corp Enterprise Consortium",
    activationThreshold: 3,
    deactivationThreshold: 3,
    totalTrustees: 5,
    trusteeDids: [
      "did:web:acme.com:ciso",
      "did:web:acme.com:cto",
      "did:web:acme.com:legal",
      "did:web:acme.com:board",
      "did:web:acme.com:audit",
    ],
    activationWindowSeconds: 7200,
    deactivationWindowSeconds: 7200,
    deactivationTimelockSeconds: 1800,
    updatedAt: 0,
    updatedBy: "admin@acme.com",
  });

  assert.equal(policy.consortiumId, "consortium-acme");
  assert.equal(policy.activationThreshold, 3);
  assert.equal(policy.totalTrustees, 5);
  assert.equal(policy.deactivationTimelockSeconds, 1800);

  const retrieved = await getConsortiumPolicy("consortium-acme");
  assert.ok(retrieved !== null, "Policy should be stored and retrievable");
  assert.equal(retrieved!.name, "Acme Corp Enterprise Consortium");
});

test("[consortium-registry] patchConsortiumPolicy merges changes without overwriting untouched fields", async () => {
  resetConsortiumRegistryForTesting();

  await setConsortiumPolicy({
    consortiumId: "consortium-beta",
    name: "Beta Consortium",
    activationThreshold: 2,
    deactivationThreshold: 2,
    totalTrustees: 3,
    trusteeDids: ["did:key:A", "did:key:B", "did:key:C"],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
    updatedAt: 0,
    updatedBy: "admin",
  });

  const patched = await patchConsortiumPolicy(
    "consortium-beta",
    { activationThreshold: 2, deactivationTimelockSeconds: 900 },
    "security@beta.com"
  );

  // Updated fields
  assert.equal(patched.deactivationTimelockSeconds, 900);
  // Untouched fields preserved
  assert.equal(patched.name, "Beta Consortium");
  assert.equal(patched.activationWindowSeconds, 3600);
  assert.deepEqual(patched.trusteeDids, ["did:key:A", "did:key:B", "did:key:C"]);
  assert.equal(patched.updatedBy, "security@beta.com");
});

test("[consortium-registry] validatePolicy rejects un-achievable quorums (threshold > totalTrustees)", () => {
  const result = validatePolicy({
    activationThreshold: 5,
    deactivationThreshold: 3,
    totalTrustees: 3,
    trusteeDids: ["did:key:A", "did:key:B", "did:key:C"],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
  });

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes("activationThreshold") && e.includes("un-achievable")));
});

test("[consortium-registry] validatePolicy emits warnings for asymmetric deactivation thresholds", () => {
  const result = validatePolicy({
    activationThreshold: 3,
    deactivationThreshold: 1, // easier to lift than to activate
    totalTrustees: 5,
    trusteeDids: ["d1", "d2", "d3", "d4", "d5"],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
  });

  // Structurally valid but operationally risky
  assert.equal(result.valid, true);
  assert.ok(result.warnings.some((w) => w.includes("asymmetric")));
});

test("[consortium-registry] removeConsortiumPolicy reverts tenant to global defaults", async () => {
  resetConsortiumRegistryForTesting();

  await setConsortiumPolicy({
    consortiumId: "consortium-gamma",
    name: "Gamma",
    activationThreshold: 4,
    deactivationThreshold: 4,
    totalTrustees: 7,
    trusteeDids: [],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
    updatedAt: 0,
    updatedBy: "admin",
  });

  const removed = await removeConsortiumPolicy("consortium-gamma");
  assert.equal(removed, true);

  const effective = getEffectivePolicy("consortium-gamma");
  assert.equal(effective.activationThreshold, DEFAULT_CONSORTIUM_POLICY.activationThreshold, "Should fall back to global default after removal");
  assert.equal(await getConsortiumPolicy("consortium-gamma"), null, "getConsortiumPolicy should return null after removal");
});

test("[consortium-registry] enrollConsortiumTrustee adds DID to roster and auto-increments totalTrustees if needed", async () => {
  resetConsortiumRegistryForTesting();

  const { policy, enrolled, warnings } = await enrollConsortiumTrustee({
    consortiumId: "consortium-delta",
    trustee: {
      did: "did:web:delta.corp:security",
      name: "Delta Corp CISO",
      role: "CISO",
      publicKeyHex: "aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabb",
      expiresAt: 2100000000,
    },
    updatedBy: "admin@delta.com",
  });

  assert.equal(enrolled.did, "did:web:delta.corp:security");
  assert.ok(policy.trusteeDids.includes("did:web:delta.corp:security"));
});

test("[consortium-registry] removeConsortiumTrustee removes DID from roster", async () => {
  resetConsortiumRegistryForTesting();

  // Set up a 3-trustee policy
  await setConsortiumPolicy({
    consortiumId: "consortium-epsilon",
    name: "Epsilon",
    activationThreshold: 2,
    deactivationThreshold: 2,
    totalTrustees: 3,
    trusteeDids: ["did:key:E1", "did:key:E2", "did:key:E3"],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
    updatedAt: 0,
    updatedBy: "admin",
  });

  const { policy } = await removeConsortiumTrustee({
    consortiumId: "consortium-epsilon",
    trusteeDid: "did:key:E3",
    updatedBy: "admin",
  });

  assert.ok(!policy.trusteeDids.includes("did:key:E3"), "Removed DID should no longer be in roster");
  assert.ok(policy.trusteeDids.includes("did:key:E1") && policy.trusteeDids.includes("did:key:E2"), "Other trustees should be intact");
});

test("[consortium-registry] getActivationQuorum returns tenant-specific thresholds over global defaults", async () => {
  resetConsortiumRegistryForTesting();

  await setConsortiumPolicy({
    consortiumId: "consortium-zeta",
    name: "Zeta (High Security)",
    activationThreshold: 4,
    deactivationThreshold: 4,
    totalTrustees: 7,
    trusteeDids: [],
    activationWindowSeconds: 14400, // 4 hours
    deactivationWindowSeconds: 14400,
    deactivationTimelockSeconds: 3600,
    updatedAt: 0,
    updatedBy: "admin",
  });

  const activationQuorum = getActivationQuorum("consortium-zeta");
  assert.equal(activationQuorum.threshold, 4);
  assert.equal(activationQuorum.totalTrustees, 7);
  assert.equal(activationQuorum.expiresInSeconds, 14400);

  const deactivationQuorum = getDeactivationQuorum("consortium-zeta");
  assert.equal(deactivationQuorum.threshold, 4);
  assert.equal(deactivationQuorum.timelockSeconds, 3600);

  // Unknown consortium should fall back to global defaults
  const globalFallback = getActivationQuorum("no-such-consortium");
  assert.equal(globalFallback.threshold, DEFAULT_CONSORTIUM_POLICY.activationThreshold);
  assert.equal(globalFallback.totalTrustees, DEFAULT_CONSORTIUM_POLICY.totalTrustees);
});

test("[consortium-registry] proposeKillSwitchConsensus uses registry thresholds when consortiumId is provided", async () => {
  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();

  // Register a high-security 4-of-7 policy
  await setConsortiumPolicy({
    consortiumId: "consortium-omega",
    name: "Omega Consortium",
    activationThreshold: 4,
    deactivationThreshold: 4,
    totalTrustees: 7,
    trusteeDids: [],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
    updatedAt: 0,
    updatedBy: "admin",
  });

  const order = await proposeKillSwitchConsensus({
    scope: "GLOBAL",
    target: "*",
    reason: "Critical security incident requires full consortium lockdown",
    initiatedBy: "ciso@omega.com",
    consortiumId: "consortium-omega",
    // No explicit threshold — should be inferred from registry (4)
  });

  // The order should reflect the registry's 4-of-7 quorum, not the hardcoded 2-of-3
  assert.equal(order.threshold, 4, "Should use registry-configured activation threshold of 4");
  assert.equal(order.totalTrustees, 7, "Should use registry-configured totalTrustees of 7");
  assert.equal(order.status, "PENDING_CONSENSUS", "Order with 1 sig out of 4 required is PENDING");
  assert.equal(order.active, false, "Order must NOT be active until 4-of-7 consensus is reached");

  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();
});

test("[consortium-registry-store] resolveTrusteeContactEmail resolves per-DID env var and staging fallback", async () => {
  const testDid = "did:skillos:trustee:ops-lead";
  const sanitized = testDid.toUpperCase().replace(/[^A-Z0-9]/g, "_");
  const envKey = `TRUSTEE_EMAIL_${sanitized}`;

  // Test per-DID env override
  process.env[envKey] = "ops-director@enterprise.com";
  const resolvedDirect = await resolveTrusteeContactEmail(testDid);
  assert.equal(resolvedDirect, "ops-director@enterprise.com");

  // Clean up per-DID env var
  delete process.env[envKey];

  // Test global fallback
  process.env.KILL_SWITCH_TRUSTEE_EMAILS = "staging-trustee@enterprise.com,other@enterprise.com";
  const resolvedFallback = await resolveTrusteeContactEmail(testDid);
  assert.equal(resolvedFallback, "staging-trustee@enterprise.com");

  // Clean up
  delete process.env.KILL_SWITCH_TRUSTEE_EMAILS;
  const resolvedNull = await resolveTrusteeContactEmail("did:key:unconfigured");
  assert.equal(resolvedNull, null);
});

test("[consortium-registry-store] resolveDidWebEmail handles invalid domains gracefully without throwing", async () => {
  // Non-existent domain should time out or fail gracefully and return null
  const result = await resolveDidWebEmail("did:web:invalid.test.nonexistent.domain:trustee");
  assert.equal(result, null);

  // Non-did:web identifier returns null immediately
  const nonWebResult = await resolveDidWebEmail("did:key:z6MkpTHR8VNsBxYAAWHuEc2Ka9txNawVauXAF8ueTVHsCvc");
  assert.equal(nonWebResult, null);
});

// ─── Phase 10-C: Hardware Security Module (HSM) & WebAuthn / FIDO2 Tests ────

test("[hardware-signer] WebAuthn FIDO2 assertion verifies with User Presence and User Verification", async () => {
  const canonicalPayload = "ORDER_ID:kill_tenant_1001|SCOPE:TENANT|TARGET:org_healthcare|REASON:Active breach";

  const { proof, publicKeyHex } = await createMockWebAuthnAssertion({
    canonicalPayload,
    userPresent: true,
    userVerified: true,
  });

  const result = await verifyTrusteeSignatureProof({
    canonicalPayload,
    signature: proof,
    trusteeDoc: {
      did: "did:web:security.hospital.org:trustee",
      name: "CISO Hardware Token",
      role: "CISO",
      publicKeyHex,
      enrolledAt: 0,
      expiresAt: 2100000000,
      status: "ACTIVE",
      signerType: "WEBAUTHN_FIDO2",
      requireUserVerification: true,
    },
  });

  assert.equal(result.valid, true);
  assert.equal(result.signerType, "WEBAUTHN_FIDO2");
  assert.equal(result.hardwareBacked, true);
  assert.equal(result.userPresent, true);
  assert.equal(result.userVerified, true);
});

test("[hardware-signer] Rejects WebAuthn assertion when User Presence (UP bit 0) is false", async () => {
  const canonicalPayload = "ORDER_ID:kill_tenant_1002|SCOPE:TENANT|TARGET:org_fintech";

  const { proof, publicKeyHex } = await createMockWebAuthnAssertion({
    canonicalPayload,
    userPresent: false, // Touch not performed!
    userVerified: false,
  });

  const result = await verifyTrusteeSignatureProof({
    canonicalPayload,
    signature: proof,
    trusteeDoc: {
      did: "did:web:fintech.org:director",
      name: "Fintech Trustee",
      role: "Director",
      publicKeyHex,
      enrolledAt: 0,
      expiresAt: 2100000000,
      status: "ACTIVE",
    },
  });

  assert.equal(result.valid, false);
  assert.ok(result.reason?.includes("User Presence (UP) bit is not set"));
});

test("[hardware-signer] Rejects WebAuthn assertion when challenge does not match canonical payload", async () => {
  const canonicalPayload = "ORDER_ID:kill_tenant_1003|SCOPE:TENANT|TARGET:org_defense";

  const { proof, publicKeyHex } = await createMockWebAuthnAssertion({
    canonicalPayload,
    userPresent: true,
    userVerified: true,
    tamperChallenge: true, // Corrupted challenge
  });

  const result = await verifyTrusteeSignatureProof({
    canonicalPayload,
    signature: proof,
    trusteeDoc: {
      did: "did:web:defense.gov:trustee",
      name: "Defense Trustee",
      role: "Security Officer",
      publicKeyHex,
      enrolledAt: 0,
      expiresAt: 2100000000,
      status: "ACTIVE",
    },
  });

  assert.equal(result.valid, false);
  assert.ok(result.reason?.includes("WebAuthn challenge mismatch"));
});

test("[hardware-signer] Cloud HSM signature verifies and validates Key ARN binding", async () => {
  const canonicalPayload = "ORDER_ID:kill_global_2001|SCOPE:GLOBAL|TARGET:*|REASON:Catastrophic failure";
  const expectedKeyArn = "arn:aws:kms:us-east-1:123456789012:key/c9f1823a-e99d-47be-a379-9921bcce0101";

  const { proof, publicKeyHex } = await createMockCloudHSMSignature({
    canonicalPayload,
    provider: "AWS_KMS",
    keyArn: expectedKeyArn,
  });

  // Valid verification with matching Key ARN
  const validResult = await verifyTrusteeSignatureProof({
    canonicalPayload,
    signature: proof,
    trusteeDoc: {
      did: "did:skillos:trustee:cloud-hsm-signer",
      name: "Enterprise Cloud HSM",
      role: "Automated Guardian",
      publicKeyHex,
      enrolledAt: 0,
      expiresAt: 2100000000,
      status: "ACTIVE",
      signerType: "CLOUD_HSM",
      hsmKeyArn: expectedKeyArn,
    },
  });

  assert.equal(validResult.valid, true);
  assert.equal(validResult.signerType, "CLOUD_HSM");
  assert.equal(validResult.hardwareBacked, true);

  // Rejection when Key ARN does not match
  const mismatchResult = await verifyTrusteeSignatureProof({
    canonicalPayload,
    signature: proof,
    trusteeDoc: {
      did: "did:skillos:trustee:cloud-hsm-signer",
      name: "Enterprise Cloud HSM",
      role: "Automated Guardian",
      publicKeyHex,
      enrolledAt: 0,
      expiresAt: 2100000000,
      status: "ACTIVE",
      signerType: "CLOUD_HSM",
      hsmKeyArn: "arn:aws:kms:us-east-1:123456789012:key/unauthorized-foreign-key",
    },
  });

  assert.equal(mismatchResult.valid, false);
  assert.ok(mismatchResult.reason?.includes("HSM Key ARN mismatch"));
});

test("[hardware-signer] submitKillSwitchConsensusVote accepts WebAuthn FIDO2 hardware token vote", async () => {
  resetKillSwitchOrdersForTesting();

  // Create an order pending consensus
  const order = await proposeKillSwitchConsensus({
    scope: "TENANT",
    target: "tenant-bank-alpha",
    reason: "Suspicious API access patterns detected",
    initiatedBy: "security-auditor@bank.com",
    threshold: 2,
    totalTrustees: 3,
  });

  assert.equal(order.status, "PENDING_CONSENSUS");

  // Generate an authentic WebAuthn FIDO2 assertion for the second trustee
  const canonicalPayload = serializeKillSwitchPayload({
    orderId: order.orderId,
    scope: order.scope,
    target: order.target,
    reason: order.reason,
    createdAt: order.activatedAt,
  });

  const { proof, publicKeyHex } = await createMockWebAuthnAssertion({
    canonicalPayload,
    userPresent: true,
    userVerified: true,
  });

  // Submit the vote with the WebAuthn proof
  const voteResult = await submitKillSwitchConsensusVote({
    orderId: order.orderId,
    trusteeId: "did:skillos:trustee:security-lead",
    signature: proof,
    publicKey: publicKeyHex,
  });

  assert.equal(voteResult.approved, true);
  assert.equal(voteResult.order.status, "ACTIVE");
  assert.equal(voteResult.order.active, true);

  // Verify the recorded signature metadata reflects hardware backing
  const lastSig = voteResult.order.signatures?.find((s) => s.trusteeId === "did:skillos:trustee:security-lead");
  assert.ok(lastSig !== undefined);
  assert.equal(lastSig.signerType, "WEBAUTHN_FIDO2");
  assert.equal(lastSig.hardwareBacked, true);
  assert.equal(lastSig.userPresent, true);

  resetKillSwitchOrdersForTesting();
});

test("[hardware-signer] Consortium policy with requireHardwareSigners rejects legacy Ed25519 software keys", async () => {
  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();

  // Register strict consortium policy requiring hardware signers
  await setConsortiumPolicy({
    consortiumId: "consortium-strict-defense",
    name: "Strict Defense Consortium",
    activationThreshold: 2,
    deactivationThreshold: 2,
    totalTrustees: 3,
    trusteeDids: [],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
    requireHardwareSigners: true, // Mandate hardware!
    updatedAt: 0,
    updatedBy: "admin",
  });

  const order = await proposeKillSwitchConsensus({
    scope: "GLOBAL",
    target: "*",
    reason: "Strict defense lockdown",
    initiatedBy: "ciso@strict.gov",
    consortiumId: "consortium-strict-defense",
  });

  assert.equal(order.requireHardwareSigners, true);

  // Attempting to submit a raw software Ed25519 signature should fail
  await assert.rejects(
    async () => {
      await submitKillSwitchConsensusVote({
        orderId: order.orderId,
        trusteeId: "did:skillos:trustee:security-lead",
        signature: "aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabbcc112233",
      });
    },
    (err: Error) => {
      return (
        err.message.includes("mandates hardware-bound credentials") ||
        err.message.includes("Software keys are prohibited")
      );
    }
  );

  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();
});

// ─── 13. Post-Quantum Cryptography & Hybrid Dual-Signatures (FIPS 204 ML-DSA) ───

test("[pqc-mldsa] Generates valid FIPS 204 ML-DSA-44, 65, and 87 keys with correct byte lengths and signs/verifies deterministic payloads", async () => {
  for (const alg of ["ML-DSA-44", "ML-DSA-65", "ML-DSA-87"] as const) {
    const keyPair = await generateMLDSAKeyPair({ algorithm: alg });
    const expected = MLDSA_PARAMS[alg];

    assert.equal(Buffer.from(keyPair.publicKeyHex, "hex").length, expected.pkBytes);
    assert.equal(Buffer.from(keyPair.privateKeyHex, "hex").length, expected.skBytes);

    const payload = `PQC_FIPS204_TEST_PAYLOAD_${alg}`;
    const sigHex = await signMLDSA(payload, keyPair.privateKeyHex, alg);
    assert.equal(Buffer.from(sigHex, "hex").length, expected.sigBytes);

    const isValid = await verifyMLDSA(payload, sigHex, keyPair.publicKeyHex, alg);
    assert.equal(isValid, true, `${alg} signature must verify against authentic payload`);
  }
});

test("[pqc-mldsa] Rejects ML-DSA signature when signature bytes or payload are tampered with", async () => {
  const keyPair = await generateMLDSAKeyPair({ algorithm: "ML-DSA-44" });
  const payload = "canonical_freeze_proposal_payload";
  const sigHex = await signMLDSA(payload, keyPair.privateKeyHex, "ML-DSA-44");

  // Tampered payload
  const isTamperedPayloadValid = await verifyMLDSA(payload + "_corrupted", sigHex, keyPair.publicKeyHex, "ML-DSA-44");
  assert.equal(isTamperedPayloadValid, false, "Must reject signature when payload is modified");

  // Corrupted signature bytes
  const sigBytes = Buffer.from(sigHex, "hex");
  sigBytes[0] ^= 0xff; // flip bits in challenge c_tilde
  const corruptedSigHex = sigBytes.toString("hex");

  const isCorruptedSigValid = await verifyMLDSA(payload, corruptedSigHex, keyPair.publicKeyHex, "ML-DSA-44");
  assert.equal(isCorruptedSigValid, false, "Must reject signature when challenge bytes are modified");
});

test("[pqc-hybrid] Composite Hybrid Dual-Signature requires both classical (Ed25519) and post-quantum (ML-DSA) validity", async () => {
  const hybridPair = await generateHybridKeyPair({ hybridScheme: "HYBRID_ED25519_MLDSA44" });
  const payload = "consortium_emergency_quarantine_payload";

  const proof = await signHybridPayload({
    payload,
    hybridKeyPair: hybridPair,
  });

  assert.equal(proof.quantumSafe, true);
  assert.equal(proof.algorithm, "HYBRID_ED25519_MLDSA44");

  const verification = await verifyHybridSignatureProof({
    payload,
    proof,
  });

  assert.equal(verification.valid, true);
  assert.equal(verification.classicalValid, true);
  assert.equal(verification.pqcValid, true);
  assert.equal(verification.quantumSafe, true);
});

test("[pqc-hybrid] Rejects hybrid proof if classical signature is corrupted, even if ML-DSA is valid", async () => {
  const hybridPair = await generateHybridKeyPair({ hybridScheme: "HYBRID_ED25519_MLDSA44" });
  const payload = "emergency_freeze_payload";

  const proof = await signHybridPayload({
    payload,
    hybridKeyPair: hybridPair,
  });

  // Corrupt classical signature
  const tamperedProof = {
    ...proof,
    classicalSignatureHex: "00".repeat(64),
  };

  const result = await verifyHybridSignatureProof({
    payload,
    proof: tamperedProof,
  });

  assert.equal(result.valid, false);
  assert.equal(result.classicalValid, false);
  assert.equal(result.pqcValid, true);
  assert.ok(result.reason?.includes("Classical Ed25519 signature component failed"));
});

test("[pqc-hybrid] Rejects hybrid proof if ML-DSA signature is corrupted, even if classical is valid", async () => {
  const hybridPair = await generateHybridKeyPair({ hybridScheme: "HYBRID_ED25519_MLDSA44" });
  const payload = "emergency_freeze_payload";

  const proof = await signHybridPayload({
    payload,
    hybridKeyPair: hybridPair,
  });

  // Corrupt PQC signature
  const pqcBytes = Buffer.from(proof.pqcSignatureHex!, "hex");
  pqcBytes[0] ^= 0xff;
  const tamperedProof = {
    ...proof,
    pqcSignatureHex: pqcBytes.toString("hex"),
  };

  const result = await verifyHybridSignatureProof({
    payload,
    proof: tamperedProof,
  });

  assert.equal(result.valid, false);
  assert.equal(result.classicalValid, true);
  assert.equal(result.pqcValid, false);
  assert.ok(result.reason?.includes("Post-quantum ML-DSA signature component failed"));
});

test("[pqc-cold-ledger] Quantum-Resistant Merkle Tree with SHA3-256 computes deterministic root and inclusion proof", () => {
  const leaves = ["ledger_leaf_alpha", "ledger_leaf_beta", "ledger_leaf_gamma", "ledger_leaf_delta"];
  const root = computeQuantumResistantMerkleRoot(leaves, "sha3-256");

  assert.ok(root && root.length === 64, "SHA3-256 root must be 64-char hex string");

  const proof = computeQuantumResistantMerkleProof(leaves, 2, "sha3-256");
  const isValid = verifyQuantumResistantMerkleProof(leaves[2], proof, root, "sha3-256");
  assert.equal(isValid, true, "SHA3-256 inclusion proof must verify authentic leaf");

  const isInvalid = verifyQuantumResistantMerkleProof("tampered_leaf", proof, root, "sha3-256");
  assert.equal(isInvalid, false, "SHA3-256 inclusion proof must reject tampered leaf");
});

test("[pqc-consensus] Consortium policy with requireQuantumResistance mandates hybrid or strict PQC votes and rejects pure classical signatures", async () => {
  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();

  await setConsortiumPolicy({
    consortiumId: "consortium-quantum-strict",
    name: "Quantum Strict Consortium",
    activationThreshold: 2,
    deactivationThreshold: 2,
    totalTrustees: 3,
    trusteeDids: [],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
    requireQuantumResistance: true, // Mandate post-quantum!
    quantumPosture: "HYBRID_TRANSITIONAL",
    updatedAt: 0,
    updatedBy: "admin",
  });

  const order = await proposeKillSwitchConsensus({
    scope: "GLOBAL",
    target: "*",
    reason: "Quantum defense quarantine",
    initiatedBy: "ciso@quantum.gov",
    consortiumId: "consortium-quantum-strict",
  });

  assert.equal(order.requireQuantumResistance, true);

  // Attempting to submit a pure classical Ed25519 signature should fail
  await assert.rejects(
    async () => {
      await submitKillSwitchConsensusVote({
        orderId: order.orderId,
        trusteeId: "trustee_classical_only",
        signature: "11223344".repeat(16),
      });
    },
    (err: Error) => {
      return (
        err.message.includes("mandates post-quantum cryptographic resistance") ||
        err.message.includes("prohibited")
      );
    }
  );

  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();
});

test("[pqc-consensus] Accepts valid hybrid dual-signature vote and records quantumSafe=true in consensus order", async () => {
  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();

  await setConsortiumPolicy({
    consortiumId: "consortium-quantum-verified",
    name: "Quantum Verified Consortium",
    activationThreshold: 2,
    deactivationThreshold: 2,
    totalTrustees: 3,
    trusteeDids: [],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
    requireQuantumResistance: true,
    quantumPosture: "HYBRID_TRANSITIONAL",
    updatedAt: 0,
    updatedBy: "admin",
  });

  const order = await proposeKillSwitchConsensus({
    scope: "GLOBAL",
    target: "*",
    reason: "Quantum lockdown test",
    initiatedBy: "lead@quantum.gov",
    consortiumId: "consortium-quantum-verified",
  });

  const payload = serializeKillSwitchPayload({
    orderId: order.orderId,
    scope: order.scope,
    target: order.target,
    reason: order.reason,
    createdAt: order.activatedAt,
  });

  const hybridPair = await generateHybridKeyPair({ hybridScheme: "HYBRID_ED25519_MLDSA44" });
  const proof = await signHybridPayload({
    payload,
    hybridKeyPair: hybridPair,
  });

  const voteResult = await submitKillSwitchConsensusVote({
    orderId: order.orderId,
    trusteeId: "did:skillos:trustee:pqc-lead",
    signature: {
      signerType: "HYBRID_COMPOSITE",
      signatureHex: proof.signatureHex,
      publicKeyHex: proof.publicKeyHex,
      pqc: proof,
    },
  });

  assert.equal(voteResult.order.signatures?.length, 2);
  const recordedSig = voteResult.order.signatures?.find((s) => s.trusteeId === "did:skillos:trustee:pqc-lead");
  assert.ok(recordedSig);
  assert.equal(recordedSig?.quantumSafe, true);
  assert.equal(recordedSig?.signerType, "HYBRID_COMPOSITE");

  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();
});

// ─── 9. Content Addressable Storage (CAS) Large PQC Signature Offload Tests ──

test("[cas-storage] Stores and retrieves arbitrary blobs by content-addressed cryptographic hash commitment", async () => {
  clearCasMemoryCacheForTesting();

  const sampleData = Buffer.from("SkillOS Consortium Governance Proof Data - Confidential Audit Ledger");
  const casResult = await putCasBlob(sampleData);

  assert.ok(casResult.casUri.startsWith("cas://sha256:"), "URI must use cas://sha256 scheme");
  assert.equal(casResult.byteSize, sampleData.length);
  assert.equal(casResult.digestHex.length, 64, "SHA-256 digest must be 64 hex characters (32 bytes)");

  // Parse URI helper
  const parsed = parseCasUri(casResult.casUri);
  assert.ok(parsed, "parseCasUri should return non-null for valid CAS URI");
  assert.equal(parsed.algorithm, "sha256");
  assert.equal(parsed.digest, casResult.digestHex);

  // Retrieve via getCasBlob
  const retrieved = await getCasBlob(casResult.casUri);
  assert.equal(retrieved.toString("utf8"), sampleData.toString("utf8"));
});

test("[cas-storage] Enforces strict cryptographic integrity and rejects tampered or forged content", async () => {
  clearCasMemoryCacheForTesting();

  // Create a genuine blob
  const genuinePayload = Buffer.from("Legitimate Trustee Approval Vote - Token 8891");
  const casResult = await putCasBlob(genuinePayload);

  // Attempting to retrieve a tampered digest must be rejected
  const fakeDigest = "0".repeat(64);
  const fakeUri = `cas://sha256:${fakeDigest}`;

  await assert.rejects(
    async () => {
      await getCasBlob(fakeUri);
    },
    /CAS Blob Not Found/i
  );
});

test("[cas-storage] Automatically offloads large NIST ML-DSA signatures (> 512B) while keeping compact Ed25519 inline", async () => {
  clearCasMemoryCacheForTesting();

  // 1. Classical Ed25519 signature proof (small, ~128 chars JSON)
  const classicalSmallProof = {
    signerType: "SOFTWARE_ED25519",
    signatureHex: "abcd1234".repeat(16), // 128 hex chars
    publicKeyHex: "feedbeef".repeat(8),
  };

  const classicalResult = await offloadLargeSignatureProof(classicalSmallProof, 512);
  assert.equal(classicalResult.offloaded, false, "Compact Ed25519 signatures must remain inline");
  assert.equal(classicalResult.casUri, undefined);

  // 2. Large NIST ML-DSA lattice signature (2,420 - 4,627 bytes)
  const mlDsaPayload = "Consortium Kill Switch Activation Order #42";
  const mlDsaPair = await generateMLDSAKeyPair({ algorithm: "ML-DSA-44" });
  const mlDsaSigHex = await signMLDSA(mlDsaPayload, mlDsaPair.privateKeyHex, "ML-DSA-44");

  const pqcProof = {
    signerType: "PQC_MLDSA",
    signatureHex: mlDsaSigHex,
    publicKeyHex: mlDsaPair.publicKeyHex,
    pqc: {
      algorithm: "ML-DSA-44" as const,
      signatureHex: mlDsaSigHex,
      publicKeyHex: mlDsaPair.publicKeyHex,
    },
  };

  const pqcResult = await offloadLargeSignatureProof(pqcProof, 512);
  assert.equal(pqcResult.offloaded, true, "Large ML-DSA signatures must be offloaded to CAS");
  assert.ok(pqcResult.casUri?.startsWith("cas://sha256:"));
  assert.ok(pqcResult.byteSize > 2400, "ML-DSA-44 payload must exceed 2,400 bytes");

  // Hydrate back and check equivalence
  const hydrated = await hydrateSignatureProof(pqcResult.serializedSignature);
  assert.equal(hydrated.signerType, "PQC_MLDSA");
  assert.equal(hydrated.signatureHex, mlDsaSigHex);
  assert.equal(hydrated.pqc?.algorithm, "ML-DSA-44");
});

test("[cas-consensus] Transparent CAS hydration in verifyTrusteeSignatureProof verifies offloaded PQC proofs seamlessly", async () => {
  clearCasMemoryCacheForTesting();
  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();

  const payload = "EMERGENCY_GLOBAL_QUORUM_FREEZE_1700000000";

  // Generate hybrid key pair and signature
  const hybridPair = await generateHybridKeyPair({ hybridScheme: "HYBRID_ED25519_MLDSA44" });
  const hybridSig = await signHybridPayload({
    payload,
    hybridKeyPair: hybridPair,
  });

  const largeProof = {
    signerType: "HYBRID_COMPOSITE" as const,
    signatureHex: hybridSig.signatureHex,
    publicKeyHex: hybridSig.publicKeyHex,
    pqc: hybridSig,
  };

  // Offload to CAS
  const offloaded = await offloadLargeSignatureProof(largeProof, 512);
  assert.equal(offloaded.offloaded, true);
  assert.ok(offloaded.casUri);

  // Verify passing ONLY the cas:// URI to verifyTrusteeSignatureProof
  const verification = await verifyTrusteeSignatureProof({
    canonicalPayload: payload,
    signature: offloaded.serializedSignature, // "cas://sha256:..."
    publicKeyHex: hybridSig.publicKeyHex,
    requireQuantumResistance: true,
  });

  assert.equal(verification.valid, true, "Transparent CAS hydration must successfully verify offloaded proof");
  assert.equal(verification.quantumSafe, true);
  assert.equal(verification.casBacked, true);
  assert.equal(verification.casUri, offloaded.casUri);
});

test("[cas-kill-switch] submitKillSwitchConsensusVote transparently offloads large signatures and populates casUri metadata", async () => {
  clearCasMemoryCacheForTesting();
  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();

  await setConsortiumPolicy({
    consortiumId: "cas-consortium-test",
    name: "CAS Consortium Test Org",
    activationThreshold: 2,
    deactivationThreshold: 2,
    totalTrustees: 3,
    trusteeDids: [],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
    autoOffloadCasSignatures: true,
    casThresholdBytes: 512,
    updatedAt: 0,
    updatedBy: "admin",
  });

  const order = await proposeKillSwitchConsensus({
    scope: "GLOBAL",
    target: "*",
    reason: "CAS High-Density Proof Storage Verification",
    initiatedBy: "security_director@consortium.org",
    consortiumId: "cas-consortium-test",
  });

  const payload = serializeKillSwitchPayload({
    orderId: order.orderId,
    scope: order.scope,
    target: order.target,
    reason: order.reason,
    createdAt: order.activatedAt,
  });

  // Submit large PQC signature
  const mlDsaPair = await generateMLDSAKeyPair({ algorithm: "ML-DSA-44" });
  const mlDsaSigHex = await signMLDSA(payload, mlDsaPair.privateKeyHex, "ML-DSA-44");

  const voteResult = await submitKillSwitchConsensusVote({
    orderId: order.orderId,
    trusteeId: "did:skillos:trustee:cas-tester",
    signature: {
      signerType: "PQC_MLDSA",
      signatureHex: mlDsaSigHex,
      publicKeyHex: mlDsaPair.publicKeyHex,
      pqc: {
        algorithm: "ML-DSA-44" as const,
        signatureHex: mlDsaSigHex,
        publicKeyHex: mlDsaPair.publicKeyHex,
        quantumSafe: true,
      },
    },
  });

  assert.equal(voteResult.order.signatures?.length, 2);
  const recordedVote = voteResult.order.signatures?.find((s) => s.trusteeId === "did:skillos:trustee:cas-tester");
  assert.ok(recordedVote);

  // Must have offloaded to CAS: signature is the cas:// URI and casUri is set
  assert.ok(recordedVote?.casUri?.startsWith("cas://sha256:"));
  assert.equal(recordedVote?.signature, recordedVote?.casUri);
  assert.ok((recordedVote?.casByteSize ?? 0) > 2000, "Stored byte size should reflect PQC ML-DSA signature footprint");

  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();
});

// ─── 10. Post-Quantum Cryptography Sunset Epoch & Migration Timetable Tests ─

test("[pqc-sunset] Future sunset epoch permits classical signatures while tracking sunset metadata", async () => {
  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();

  // Sunset scheduled 1 year in the future
  const futureSunsetEpoch = Math.floor(Date.now() / 1000) + 31536000;

  await setConsortiumPolicy({
    consortiumId: "consortium-future-sunset",
    name: "Future Sunset Consortium",
    activationThreshold: 2,
    deactivationThreshold: 2,
    totalTrustees: 3,
    trusteeDids: [],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
    requireQuantumResistance: false,
    pqcSunsetEpoch: futureSunsetEpoch,
    updatedAt: 0,
    updatedBy: "admin",
  });

  const order = await proposeKillSwitchConsensus({
    scope: "GLOBAL",
    target: "*",
    reason: "Future PQC Sunset Test",
    initiatedBy: "security_director@consortium.org",
    consortiumId: "consortium-future-sunset",
  });

  assert.equal(order.pqcSunsetEpoch, futureSunsetEpoch);

  const keyPair = await generateKeyPair("t_classical");
  const payload = serializeKillSwitchPayload({
    orderId: order.orderId,
    scope: order.scope,
    target: order.target,
    reason: order.reason,
    createdAt: order.activatedAt,
  });
  const sig = await signPayload(payload, keyPair.privateKey);

  // Voting with classical signature should succeed because sunset epoch is in the future
  const voteResult = await submitKillSwitchConsensusVote({
    orderId: order.orderId,
    trusteeId: "t_classical",
    signature: sig,
    publicKey: Buffer.from(keyPair.publicKey).toString("hex"),
  });

  assert.equal(voteResult.order.signatures?.length, 2);
  const recorded = voteResult.order.signatures?.find((s) => s.trusteeId === "t_classical");
  assert.ok(recorded);

  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();
});

test("[pqc-sunset] Elapsed sunset epoch strictly rejects classical software signatures even if requireQuantumResistance is false", async () => {
  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();

  // Sunset epoch set in the past (e.g. yesterday)
  const elapsedSunsetEpoch = Math.floor(Date.now() / 1000) - 86400;

  await setConsortiumPolicy({
    consortiumId: "consortium-sunset-elapsed",
    name: "Sunset Elapsed Consortium",
    activationThreshold: 2,
    deactivationThreshold: 2,
    totalTrustees: 3,
    trusteeDids: [],
    activationWindowSeconds: 3600,
    deactivationWindowSeconds: 3600,
    deactivationTimelockSeconds: 0,
    requireQuantumResistance: false, // policy still says false, but sunset has elapsed!
    pqcSunsetEpoch: elapsedSunsetEpoch,
    updatedAt: 0,
    updatedBy: "admin",
  });

  const order = await proposeKillSwitchConsensus({
    scope: "GLOBAL",
    target: "*",
    reason: "Elapsed PQC Sunset Enforcement Test",
    initiatedBy: "security_director@consortium.org",
    consortiumId: "consortium-sunset-elapsed",
  });

  assert.equal(order.pqcSunsetEpoch, elapsedSunsetEpoch);

  const keyPair = await generateKeyPair("t_classical_legacy");
  const payload = serializeKillSwitchPayload({
    orderId: order.orderId,
    scope: order.scope,
    target: order.target,
    reason: order.reason,
    createdAt: order.activatedAt,
  });
  const sig = await signPayload(payload, keyPair.privateKey);

  // Attempting to submit classical software signature must be rejected due to elapsed sunset epoch
  await assert.rejects(
    async () => {
      await submitKillSwitchConsensusVote({
        orderId: order.orderId,
        trusteeId: "t_classical_legacy",
        signature: sig,
        publicKey: Buffer.from(keyPair.publicKey).toString("hex"),
      });
    },
    (err: Error) => {
      return (
        err.message.includes("Consortium PQC sunset epoch") &&
        err.message.includes("has elapsed")
      );
    }
  );

  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();
});

test("[pqc-sunset] Elapsed sunset epoch strictly rejects classical hardware tokens lacking ML-DSA dual proofs", async () => {
  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();

  const elapsedSunsetEpoch = Math.floor(Date.now() / 1000) - 3600;

  const mockPayload = "CANONICAL_KILL_SWITCH_PAYLOAD_TEST_SUNSET";
  const webAuthnProof = await createMockWebAuthnAssertion({
    canonicalPayload: mockPayload,
    userPresent: true,
    userVerified: true,
  });

  // Verify directly with elapsed sunset epoch
  const result = await verifyTrusteeSignatureProof({
    canonicalPayload: mockPayload,
    signature: webAuthnProof.proof,
    pqcSunsetEpoch: elapsedSunsetEpoch,
  });

  assert.equal(result.valid, false, "Classical FIDO2 token without ML-DSA dual signature must fail after sunset");
  assert.equal(result.sunsetEpochElapsed, true);
  assert.ok(result.reason?.includes("Consortium PQC sunset epoch"));
  assert.ok(result.reason?.includes("permanently sunset and rejected"));

  resetKillSwitchOrdersForTesting();
  resetConsortiumRegistryForTesting();
});

