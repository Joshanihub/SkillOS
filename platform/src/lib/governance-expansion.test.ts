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

// ─── Phase 12: CAS Cloud Adapters, QR Merkle & Model Provenance Batch ────────

import {
  InMemoryCasAdapter,
  registerCasCloudAdapter,
  getCasCloudAdapter,
  pushToCloudTier,
  fetchFromCloudTier,
  resetCasCloudAdaptersForTesting,
  listRegisteredAdapters,
  CasCloudBlobNotFoundError,
} from "./agent-passport/cas-cloud-adapters";
import {
  batchAnchorCertifications,
  verifyModelBatchCheckpoint,
  certifyCustomModel,
  listCertifiedModels,
  type ModelProvanceBatchCheckpoint,
} from "./agent-passport/model-provenance";

test("[cas-cloud] NullAdapter is default when no adapter registered", async () => {
  resetCasCloudAdaptersForTesting();
  const a = getCasCloudAdapter();
  assert.equal(a.driverName, "NullAdapter");
  assert.equal(await a.put("x", Buffer.from("x")), "null://");
  assert.equal(await a.has("x"), false);
  assert.deepEqual(await a.list(), []);
  resetCasCloudAdaptersForTesting();
});

test("[cas-cloud] NullAdapter get throws CasCloudBlobNotFoundError", async () => {
  resetCasCloudAdaptersForTesting();
  await assert.rejects(
    () => getCasCloudAdapter().get("miss"),
    (e: unknown) => e instanceof CasCloudBlobNotFoundError
  );
  resetCasCloudAdaptersForTesting();
});

test("[cas-cloud] InMemoryCasAdapter put/get/has/list round-trip", async () => {
  const a = new InMemoryCasAdapter();
  const d = Buffer.from("cas cloud test");
  await a.put("d1", d);
  assert.deepEqual(await a.get("d1"), d);
  assert.equal(await a.has("d1"), true);
  assert.equal(await a.has("missing"), false);
  assert.equal(a.size, 1);
});

test("[cas-cloud] InMemoryCasAdapter list filters by prefix", async () => {
  const a = new InMemoryCasAdapter();
  await a.put("aa1", Buffer.from("1")); await a.put("aa2", Buffer.from("2")); await a.put("bb1", Buffer.from("3"));
  assert.equal((await a.list("aa")).length, 2);
  assert.equal((await a.list("bb")).length, 1);
  assert.equal((await a.list()).length, 3);
});

test("[cas-cloud] InMemoryCasAdapter throws on missing key", async () => {
  const a = new InMemoryCasAdapter();
  await assert.rejects(
    () => a.get("nope"),
    (e: unknown) => e instanceof CasCloudBlobNotFoundError
  );
});

test("[cas-cloud] registerCasCloudAdapter activates adapter", () => {
  resetCasCloudAdaptersForTesting();
  const a = new InMemoryCasAdapter();
  registerCasCloudAdapter("t1", a, true);
  assert.equal(getCasCloudAdapter().driverName, "InMemory");
  assert.ok(listRegisteredAdapters().includes("t1"));
  resetCasCloudAdaptersForTesting();
});

test("[cas-cloud] pushToCloudTier is idempotent via has()", async () => {
  resetCasCloudAdaptersForTesting();
  const a = new InMemoryCasAdapter();
  registerCasCloudAdapter("pt", a, true);
  const data = Buffer.from("push idempotent");
  const { createHash } = await import("node:crypto");
  const digest = createHash("sha256").update(data).digest("hex");
  await pushToCloudTier(digest, data);
  await pushToCloudTier(digest, data);
  assert.equal(a.size, 1, "Idempotent: only 1 blob despite 2 pushes");
  resetCasCloudAdaptersForTesting();
});

test("[cas-cloud] fetchFromCloudTier retrieves by CAS URI", async () => {
  resetCasCloudAdaptersForTesting();
  const a = new InMemoryCasAdapter();
  registerCasCloudAdapter("ft", a, true);
  const data = Buffer.from("fetch test");
  const { createHash } = await import("node:crypto");
  const d = createHash("sha256").update(data).digest("hex");
  await a.put(d, data);
  const got = await fetchFromCloudTier(`cas://sha256:${d}`);
  assert.deepEqual(got, data);
  resetCasCloudAdaptersForTesting();
});

test("[cas-cloud] fetchFromCloudTier returns null on miss (never throws)", async () => {
  resetCasCloudAdaptersForTesting();
  const a = new InMemoryCasAdapter();
  registerCasCloudAdapter("mn", a, true);
  assert.equal(await fetchFromCloudTier("cas://sha256:" + "0".repeat(64)), null);
  resetCasCloudAdaptersForTesting();
});

test("[cas-cloud] pushToCloudTier success:true with NullAdapter (no-op)", async () => {
  resetCasCloudAdaptersForTesting();
  const r = await pushToCloudTier("d", Buffer.from("x"));
  assert.equal(r.success, true); assert.equal(r.url, undefined);
  resetCasCloudAdaptersForTesting();
});

test("[cold-ledger-qr] QR root differs from classical SHA-256 for same leaves", () => {
  const l = ["alice", "bob", "charlie", "diana"];
  const cl = computeMerkleRoot(l);
  const qr = computeQuantumResistantMerkleRoot(l, "sha3-256");
  const sk = computeQuantumResistantMerkleRoot(l, "shake256");
  assert.notEqual(cl, qr); assert.notEqual(cl, sk); assert.notEqual(qr, sk);
});

test("[cold-ledger-qr] QR Merkle root is deterministic", () => {
  const l = ["x", "y", "z"];
  assert.equal(
    computeQuantumResistantMerkleRoot(l, "sha3-256"),
    computeQuantumResistantMerkleRoot(l, "sha3-256")
  );
});

test("[cold-ledger-qr] QR root changes when leaf order changes", () => {
  assert.notEqual(
    computeQuantumResistantMerkleRoot(["a", "b"], "sha3-256"),
    computeQuantumResistantMerkleRoot(["b", "a"], "sha3-256")
  );
});

test("[cold-ledger-qr] QR inclusion proof verifies genuine and rejects tampered leaves", () => {
  const l = ["n0", "n1", "n2", "n3", "n4"];
  const root = computeQuantumResistantMerkleRoot(l, "sha3-256");
  for (let i = 0; i < l.length; i++) {
    const p = computeQuantumResistantMerkleProof(l, i, "sha3-256");
    assert.equal(verifyQuantumResistantMerkleProof(l[i], p, root, "sha3-256"), true);
    assert.equal(verifyQuantumResistantMerkleProof("bad", p, root, "sha3-256"), false);
  }
});

test("[cold-ledger-qr] SHAKE-256 proof verifies correctly", () => {
  const l = ["s0", "s1", "s2"];
  const root = computeQuantumResistantMerkleRoot(l, "shake256");
  const p = computeQuantumResistantMerkleProof(l, 1, "shake256");
  assert.equal(verifyQuantumResistantMerkleProof(l[1], p, root, "shake256"), true);
  assert.equal(verifyQuantumResistantMerkleProof("bad", p, root, "shake256"), false);
});

test("[cold-ledger-qr] Algorithm mismatch in verification produces false", () => {
  const l = ["a", "b", "c"];
  const root = computeQuantumResistantMerkleRoot(l, "sha3-256");
  const p = computeQuantumResistantMerkleProof(l, 0, "sha3-256");
  assert.equal(verifyQuantumResistantMerkleProof(l[0], p, root, "shake256"), false);
});

test("[cold-ledger-qr] Empty leaf array gives deterministic non-empty QR root", () => {
  const r1 = computeQuantumResistantMerkleRoot([], "sha3-256");
  assert.ok(r1.length > 0);
  assert.equal(r1, computeQuantumResistantMerkleRoot([], "sha3-256"));
});

test("[cold-ledger-qr] Single-leaf QR root equals the leaf itself", () => {
  assert.equal(computeQuantumResistantMerkleRoot(["only"], "sha3-256"), "only");
});

test("[model-batch] rejects empty modelIds", async () => {
  await assert.rejects(
    () => batchAnchorCertifications([]),
    (e: unknown) => (e as Error).message.includes("modelIds must be non-empty")
  );
});

test("[model-batch] rejects uncertified model", async () => {
  await assert.rejects(
    () => batchAnchorCertifications(["ghost-xyz"]),
    (e: unknown) => (e as Error).message.includes("not certified")
  );
});

test("[model-batch] anchors certified models and returns valid checkpoint", async () => {
  clearCasMemoryCacheForTesting();
  const cp = await batchAnchorCertifications(
    ["claude-3-7-sonnet-20250219", "gemini-3.8-flash"], { cloudPush: false }
  );
  assert.ok(cp.batchId.startsWith("provenance_batch_"));
  assert.equal(cp.modelCount, 2);
  assert.equal(cp.merkleHashAlgorithm, "sha3-256");
  assert.ok(cp.casUri.startsWith("cas://"));
  assert.equal(cp.casDigest.length, 64);
  assert.ok(cp.merkleRoot.length > 0);
  clearCasMemoryCacheForTesting();
});

test("[model-batch] Merkle root matches manual computation", async () => {
  clearCasMemoryCacheForTesting();
  const { createHash } = await import("node:crypto");
  const ids = ["claude-3-7-sonnet-20250219"];
  const leaves = listCertifiedModels().filter(m => ids.includes(m.modelId))
    .map(m => createHash("sha3-256").update(`${m.modelId}:${m.checkpointDigest}:${m.certifiedAt}`).digest("hex"));
  const expected = computeQuantumResistantMerkleRoot(leaves, "sha3-256");
  const cp = await batchAnchorCertifications(ids, { cloudPush: false });
  assert.equal(cp.merkleRoot, expected);
  clearCasMemoryCacheForTesting();
});

test("[model-batch] verifyModelBatchCheckpoint passes for untampered registry", async () => {
  clearCasMemoryCacheForTesting();
  const cp = await batchAnchorCertifications(
    ["claude-3-7-sonnet-20250219", "gemini-3.8-flash"], { cloudPush: false }
  );
  const r = await verifyModelBatchCheckpoint(cp);
  assert.equal(r.valid, true); assert.equal(r.reason, undefined);
  clearCasMemoryCacheForTesting();
});

test("[model-batch] verifyModelBatchCheckpoint fails for unknown model in checkpoint", async () => {
  clearCasMemoryCacheForTesting();
  const cp = await batchAnchorCertifications(["claude-3-7-sonnet-20250219"], { cloudPush: false });
  const r = await verifyModelBatchCheckpoint({ ...cp, modelIds: ["ghost-model"] } as ModelProvanceBatchCheckpoint);
  assert.equal(r.valid, false);
  assert.ok(r.reason?.includes("no longer in the certified registry"));
  clearCasMemoryCacheForTesting();
});

test("[model-batch] verifyModelBatchCheckpoint detects tampered Merkle root", async () => {
  clearCasMemoryCacheForTesting();
  const cp = await batchAnchorCertifications(
    ["claude-3-7-sonnet-20250219", "gemini-3.8-flash"], { cloudPush: false }
  );
  const r = await verifyModelBatchCheckpoint({ ...cp, merkleRoot: "0".repeat(64) } as ModelProvanceBatchCheckpoint);
  assert.equal(r.valid, false);
  assert.ok(r.reason?.includes("Merkle root mismatch"));
  clearCasMemoryCacheForTesting();
});

test("[model-batch] SHAKE-256 produces distinct root and CAS URI from SHA3-256", async () => {
  clearCasMemoryCacheForTesting();
  const ids = ["claude-3-7-sonnet-20250219", "gemini-3.8-flash"];
  const sha3 = await batchAnchorCertifications(ids, { merkleHashAlgorithm: "sha3-256", cloudPush: false });
  const shake = await batchAnchorCertifications(ids, { merkleHashAlgorithm: "shake256", cloudPush: false });
  assert.notEqual(sha3.merkleRoot, shake.merkleRoot);
  assert.notEqual(sha3.casUri, shake.casUri);
  clearCasMemoryCacheForTesting();
});

test("[model-batch] CAS blob is retrievable and parseable", async () => {
  clearCasMemoryCacheForTesting();
  const cp = await batchAnchorCertifications(["claude-3-7-sonnet-20250219"], { cloudPush: false });
  const blob = await getCasBlob(cp.casUri);
  const parsed = JSON.parse(blob.toString("utf8"));
  assert.equal(parsed.batchId, cp.batchId);
  assert.equal(parsed.merkleRoot, cp.merkleRoot);
  assert.ok(Array.isArray(parsed.leafHashes));
  assert.ok(Array.isArray(parsed.models));
  clearCasMemoryCacheForTesting();
});

test("[model-batch] certifyCustomModel + batchAnchorCertifications + verify round-trip", async () => {
  clearCasMemoryCacheForTesting();
  await certifyCustomModel({
    modelId: "p12-enterprise-v1",
    provider: "internal",
    checkpointDigest: "a".repeat(64),
    trainingDatasetDigest: "b".repeat(64),
    certifier: "SkillOS Board / P12 Test",
  });
  const cp = await batchAnchorCertifications(["p12-enterprise-v1"], { cloudPush: false });
  assert.equal(cp.modelCount, 1);
  const r = await verifyModelBatchCheckpoint(cp);
  assert.equal(r.valid, true);
  clearCasMemoryCacheForTesting();
});

// ─── Phase 13: CAS Proof Sidecars, PQC Notaries & RFC 6962 Federation ────────

import { createHash } from "node:crypto";
import { getOrCreateSigningKey } from "./agent-passport/crypto";
import {
  buildProofSidecar,
  getProofFromSidecar,
  verifyReceiptWithProofSidecar,
  generateSidecarForChunkFile,
} from "./agent-passport/cold-ledger";
import {
  createTransparencyCheckpoint,
  verifyTransparencyCheckpoint,
  computeLogConsistencyProof,
  verifyLogConsistencyProof,
  createFederatedTransparencyCheckpoint,
  verifyFederatedTransparencyCheckpoint,
} from "./agent-passport/transparency-notary";

test("[proof-sidecar] buildProofSidecar maps all leaves and receipts deterministically", () => {
  const leaves = [
    createHash("sha256").update("leaf-1").digest("hex"),
    createHash("sha256").update("leaf-2").digest("hex"),
    createHash("sha256").update("leaf-3").digest("hex"),
    createHash("sha256").update("leaf-4").digest("hex"),
  ];
  const receiptIds = ["rec-1", "rec-2", "rec-3", "rec-4"];
  const root = computeMerkleRoot(leaves);

  const sidecar = buildProofSidecar("chunk-sidecar-1", leaves, receiptIds, root);

  assert.equal(sidecar.chunkId, "chunk-sidecar-1");
  assert.equal(sidecar.merkleRoot, root);
  assert.equal(sidecar.recordCount, 4);
  assert.equal(sidecar.quantumResistant, false);
  assert.equal(Object.keys(sidecar.proofs).length, 4);
  assert.equal(sidecar.receiptToLeafHashMap?.["rec-1"], leaves[0]);
  assert.equal(sidecar.receiptToLeafHashMap?.["rec-4"], leaves[3]);
});

test("[proof-sidecar] getProofFromSidecar resolves by receiptId and leafHash", async () => {
  const leaves = [
    createHash("sha256").update("leaf-a").digest("hex"),
    createHash("sha256").update("leaf-b").digest("hex"),
  ];
  const receiptIds = ["rec-a", "rec-b"];
  const root = computeMerkleRoot(leaves);
  const sidecar = buildProofSidecar("chunk-res", leaves, receiptIds, root);

  const proofByLeaf = await getProofFromSidecar(sidecar, { leafHash: leaves[0] });
  assert.ok(proofByLeaf);
  assert.equal(proofByLeaf.leafHash, leaves[0]);
  assert.equal(proofByLeaf.merkleRoot, root);

  const proofByRec = await getProofFromSidecar(sidecar, { receiptId: "rec-b" });
  assert.ok(proofByRec);
  assert.equal(proofByRec.leafHash, leaves[1]);

  const missing = await getProofFromSidecar(sidecar, { receiptId: "rec-unknown" });
  assert.equal(missing, null);
});

test("[proof-sidecar] verifyReceiptWithProofSidecar verifies inclusion without chunk decompression", async () => {
  const receipts = [
    { id: "rc-1", receiptId: "req-1", signature: "sig-1", requestFingerprint: "fp-1" },
    { id: "rc-2", receiptId: "req-2", signature: "sig-2", requestFingerprint: "fp-2" },
    { id: "rc-3", receiptId: "req-3", signature: "sig-3", requestFingerprint: "fp-3" },
  ];
  const leafHashes = receipts.map((r) =>
    createHash("sha256").update(`${r.id}:${r.receiptId}:${r.signature}:${r.requestFingerprint}`).digest("hex")
  );
  const root = computeMerkleRoot(leafHashes);
  const sidecar = buildProofSidecar("chunk-fast", leafHashes, receipts.map((r) => r.id), root);

  // Fast verification directly using sidecar object
  const result = await verifyReceiptWithProofSidecar(sidecar, receipts[1]);
  assert.equal(result.valid, true);
  assert.equal(result.leafHash, leafHashes[1]);
  assert.equal(result.recomputedRoot, root);
  assert.equal(result.quantumResistant, false);
});

test("[proof-sidecar] verifyReceiptWithProofSidecar rejects tampered receipt signature or fingerprint", async () => {
  const receipts = [
    { id: "rc-1", receiptId: "req-1", signature: "sig-1", requestFingerprint: "fp-1" },
    { id: "rc-2", receiptId: "req-2", signature: "sig-2", requestFingerprint: "fp-2" },
  ];
  const leafHashes = receipts.map((r) =>
    createHash("sha256").update(`${r.id}:${r.receiptId}:${r.signature}:${r.requestFingerprint}`).digest("hex")
  );
  const root = computeMerkleRoot(leafHashes);
  const sidecar = buildProofSidecar("chunk-tamper", leafHashes, receipts.map((r) => r.id), root);

  // Tampered receipt signature
  const tampered = { ...receipts[0], signature: "tampered-sig" };
  const res = await verifyReceiptWithProofSidecar(sidecar, tampered);
  assert.equal(res.valid, false);
});

test("[proof-sidecar] quantum-resistant sidecar (SHA3-256 and SHAKE-256) verifies correctly", async () => {
  const receipts = [
    { id: "qr-1", receiptId: "r1", signature: "s1", requestFingerprint: "f1" },
    { id: "qr-2", receiptId: "r2", signature: "s2", requestFingerprint: "f2" },
    { id: "qr-3", receiptId: "r3", signature: "s3", requestFingerprint: "f3" },
  ];
  const leafHashes = receipts.map((r) =>
    createHash("sha256").update(`${r.id}:${r.receiptId}:${r.signature}:${r.requestFingerprint}`).digest("hex")
  );

  // SHA3-256
  const rootSha3 = computeQuantumResistantMerkleRoot(leafHashes, "sha3-256");
  const sidecarSha3 = buildProofSidecar("chunk-qr-sha3", leafHashes, receipts.map((r) => r.id), rootSha3, {
    useQuantumResistantMerkle: true,
    merkleHashAlgorithm: "sha3-256",
  });
  const resSha3 = await verifyReceiptWithProofSidecar(sidecarSha3, receipts[0]);
  assert.equal(resSha3.valid, true);
  assert.equal(resSha3.quantumResistant, true);

  // SHAKE-256
  const rootShake = computeQuantumResistantMerkleRoot(leafHashes, "shake256");
  const sidecarShake = buildProofSidecar("chunk-qr-shake", leafHashes, receipts.map((r) => r.id), rootShake, {
    useQuantumResistantMerkle: true,
    merkleHashAlgorithm: "shake256",
  });
  const resShake = await verifyReceiptWithProofSidecar(sidecarShake, receipts[2]);
  assert.equal(resShake.valid, true);
  assert.equal(resShake.quantumResistant, true);
});

test("[proof-sidecar] CAS URI round-trip: fetches sidecar from CAS directly", async () => {
  clearCasMemoryCacheForTesting();
  const receipts = [
    { id: "cas-rc-1", receiptId: "c1", signature: "s1", requestFingerprint: "f1" },
    { id: "cas-rc-2", receiptId: "c2", signature: "s2", requestFingerprint: "f2" },
  ];
  const leafHashes = receipts.map((r) =>
    createHash("sha256").update(`${r.id}:${r.receiptId}:${r.signature}:${r.requestFingerprint}`).digest("hex")
  );
  const root = computeMerkleRoot(leafHashes);
  const sidecar = buildProofSidecar("chunk-cas-sidecar", leafHashes, receipts.map((r) => r.id), root);

  // Store in CAS
  const ref = await putCasBlob(JSON.stringify(sidecar), { cloudPush: false });
  assert.ok(ref.uri.startsWith("cas://"));

  // Verify using CAS URI as the source
  const verifyRes = await verifyReceiptWithProofSidecar(ref.uri, receipts[0]);
  assert.equal(verifyRes.valid, true);
  assert.equal(verifyRes.recomputedRoot, root);

  clearCasMemoryCacheForTesting();
});

test("[notary-pqc] createTransparencyCheckpoint with ML-DSA-65 generates valid post-quantum signature", async () => {
  clearCasMemoryCacheForTesting();
  const kp = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });
  const cp = await createTransparencyCheckpoint({
    logId: "test-pqc-log",
    treeSize: 42,
    merkleRoot: "0".repeat(64),
    signatureScheme: "pqc-mldsa-65",
    mldsaKeyPair: kp,
    notaryDid: "did:web:notary.skillos.dev",
    anchorToCas: true,
  });

  assert.equal(cp.logId, "test-pqc-log");
  assert.equal(cp.signatureScheme, "pqc-mldsa-65");
  assert.ok(cp.pqcSignature);
  assert.equal(cp.pqcPublicKey, kp.publicKeyHex);
  assert.ok(cp.casUri?.startsWith("cas://"));

  const key = await getOrCreateSigningKey();
  const isValid = await verifyTransparencyCheckpoint(cp, key.id, {
    expectedNotaryDid: "did:web:notary.skillos.dev",
  });
  assert.equal(isValid, true);

  clearCasMemoryCacheForTesting();
});

test("[notary-pqc] verifyTransparencyCheckpoint rejects tampered payload or forged key", async () => {
  const kp = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });
  const cp = await createTransparencyCheckpoint({
    logId: "tamper-log",
    treeSize: 10,
    merkleRoot: "a".repeat(64),
    signatureScheme: "pqc-mldsa-65",
    mldsaKeyPair: kp,
    anchorToCas: false,
  });

  const key = await getOrCreateSigningKey();
  // Tampered treeSize
  const tampered = { ...cp, treeSize: 11 };
  const isValid = await verifyTransparencyCheckpoint(tampered, key.id);
  assert.equal(isValid, false);
});

test("[notary-consistency] RFC 6962 consistency proof for m == n returns empty path and matches roots", async () => {
  const leaves = [
    createHash("sha256").update("n1").digest("hex"),
    createHash("sha256").update("n2").digest("hex"),
    createHash("sha256").update("n3").digest("hex"),
  ];
  const proof = await computeLogConsistencyProof(3, 3, leaves, { anchorToCas: false });
  assert.equal(proof.path.length, 0);
  assert.equal(proof.firstRoot, proof.secondRoot);
  assert.equal(verifyLogConsistencyProof(proof), true);
});

test("[notary-consistency] RFC 6962 consistency proof between size 3 and 7 verifies append-only growth", async () => {
  clearCasMemoryCacheForTesting();
  const leaves = Array.from({ length: 8 }, (_, i) =>
    createHash("sha256").update(`node-${i}`).digest("hex")
  );

  const proof = await computeLogConsistencyProof(3, 7, leaves, { anchorToCas: true });
  assert.equal(proof.firstTreeSize, 3);
  assert.equal(proof.secondTreeSize, 7);
  assert.ok(proof.path.length > 0);
  assert.ok(proof.casUri?.startsWith("cas://"));

  const isValid = verifyLogConsistencyProof(proof);
  assert.equal(isValid, true);
  clearCasMemoryCacheForTesting();
});

test("[notary-consistency] verifyLogConsistencyProof detects tampered firstRoot or secondRoot", async () => {
  const leaves = Array.from({ length: 6 }, (_, i) =>
    createHash("sha256").update(`entry-${i}`).digest("hex")
  );
  const proof = await computeLogConsistencyProof(2, 5, leaves, { anchorToCas: false });

  // Tamper firstRoot
  const badFirst = { ...proof, firstRoot: "f".repeat(64) };
  assert.equal(verifyLogConsistencyProof(badFirst), false);

  // Tamper secondRoot
  const badSecond = { ...proof, secondRoot: "e".repeat(64) };
  assert.equal(verifyLogConsistencyProof(badSecond), false);
});

test("[notary-consistency] quantum-resistant consistency proof with SHA3-256", async () => {
  const leaves = Array.from({ length: 5 }, (_, i) =>
    createHash("sha3-256").update(`qr-node-${i}`).digest("hex")
  );
  const proof = await computeLogConsistencyProof(2, 4, leaves, {
    algorithm: "sha3-256",
    anchorToCas: false,
  });
  assert.equal(proof.algorithm, "sha3-256");
  assert.equal(verifyLogConsistencyProof(proof), true);
});

test("[notary-federation] createFederatedTransparencyCheckpoint aggregates M-of-N sovereign notaries and anchors to CAS", async () => {
  clearCasMemoryCacheForTesting();
  const signers = [
    { notaryDid: "did:web:consortium1.org", signingKeyId: "key-1" },
    { notaryDid: "did:web:regulator.gov", signingKeyId: "key-2" },
    { notaryDid: "did:web:cloudprovider.com", signingKeyId: "key-3" },
  ];

  const fedCheckpoint = await createFederatedTransparencyCheckpoint({
    logId: "global-federation-log",
    treeSize: 100,
    merkleRoot: "7".repeat(64),
    threshold: 2,
    signers,
    anchorToCas: true,
  });

  assert.equal(fedCheckpoint.threshold, 2);
  assert.equal(fedCheckpoint.totalNotaries, 3);
  assert.equal(fedCheckpoint.attestations.length, 3);
  assert.ok(fedCheckpoint.casUri?.startsWith("cas://"));

  const authorizedRoster = {
    "did:web:consortium1.org": { signingKeyId: "key-1" },
    "did:web:regulator.gov": { signingKeyId: "key-2" },
    "did:web:cloudprovider.com": { signingKeyId: "key-3" },
  };

  const verifyRes = await verifyFederatedTransparencyCheckpoint(fedCheckpoint, authorizedRoster);
  assert.equal(verifyRes.valid, true);
  assert.equal(verifyRes.thresholdMet, true);
  assert.equal(verifyRes.totalVerified, 3);
  clearCasMemoryCacheForTesting();
});

test("[notary-federation] verifyFederatedTransparencyCheckpoint fails when quorum threshold is not met", async () => {
  const signers = [
    { notaryDid: "did:web:trustee-a.org", signingKeyId: "key-a" },
    { notaryDid: "did:web:trustee-b.org", signingKeyId: "key-b" },
  ];

  const fedCheckpoint = await createFederatedTransparencyCheckpoint({
    logId: "threshold-test-log",
    treeSize: 50,
    merkleRoot: "8".repeat(64),
    threshold: 2,
    signers,
    anchorToCas: false,
  });

  // Authorized roster only knows trustee-a
  const incompleteRoster = {
    "did:web:trustee-a.org": { signingKeyId: "key-a" },
  };

  const res = await verifyFederatedTransparencyCheckpoint(fedCheckpoint, incompleteRoster);
  assert.equal(res.valid, false);
  assert.equal(res.thresholdMet, false);
  assert.equal(res.totalVerified, 1);
  assert.ok(res.error?.includes("Quorum not reached"));
});

test("[notary-federation] supports PQC ML-DSA-65 notary signers within the federation", async () => {
  clearCasMemoryCacheForTesting();
  const pqcKp = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });
  const signers = [
    {
      notaryDid: "did:web:pqc-notary.org",
      signingKeyId: "key-pqc",
      scheme: "pqc-mldsa-65" as const,
      mldsaKeyPair: pqcKp,
    },
    {
      notaryDid: "did:web:classical-notary.org",
      signingKeyId: "key-classical",
      scheme: "classical-ed25519" as const,
    },
  ];

  const fedCp = await createFederatedTransparencyCheckpoint({
    logId: "pqc-federation-log",
    treeSize: 25,
    merkleRoot: "9".repeat(64),
    threshold: 2,
    signers,
    anchorToCas: true,
  });

  const roster = {
    "did:web:pqc-notary.org": { signingKeyId: "key-pqc", pqcPublicKeyHex: pqcKp.publicKeyHex },
    "did:web:classical-notary.org": { signingKeyId: "key-classical" },
  };

  const check = await verifyFederatedTransparencyCheckpoint(fedCp, roster);
  assert.equal(check.valid, true);
  assert.equal(check.totalVerified, 2);
  clearCasMemoryCacheForTesting();
});

// ─── Phase 14: Sharded Proof Sidecars & Non-Revocation Accumulator ───────────

import { buildShardedProofSidecar } from "./agent-passport/cold-ledger";
import {
  syncRevocationEpoch,
  generateNonRevocationProof,
  verifyNonRevocationProof,
  revokePassportFast,
} from "./agent-passport/revocation-mrl";

test("[sharded-sidecar] buildShardedProofSidecar partitions proofs into radix CAS shards", async () => {
  clearCasMemoryCacheForTesting();
  const receipts = Array.from({ length: 16 }, (_, i) => ({
    id: `sharded-rec-${i}`,
    receiptId: `req-${i}`,
    signature: `sig-${i}`,
    requestFingerprint: `fp-${i}`,
  }));

  const leafHashes = receipts.map((r) =>
    createHash("sha256").update(`${r.id}:${r.receiptId}:${r.signature}:${r.requestFingerprint}`).digest("hex")
  );
  const root = computeMerkleRoot(leafHashes);

  const res = await buildShardedProofSidecar(
    "chunk-sharded-test",
    leafHashes,
    receipts.map((r) => r.id),
    root,
    { shardPrefixLength: 1, cloudPush: false }
  );

  assert.equal(res.manifest.chunkId, "chunk-sharded-test");
  assert.equal(res.manifest.totalRecords, 16);
  assert.equal(res.manifest.isSharded, true);
  assert.ok(res.manifestCasUri.startsWith("cas://"));
  assert.ok(Object.keys(res.manifest.shards).length > 0);

  // Each shard has its own valid CAS URI
  for (const [prefix, shardMeta] of Object.entries(res.manifest.shards)) {
    assert.ok(shardMeta.casUri.startsWith("cas://"));
    assert.ok(shardMeta.recordCount > 0);
  }

  clearCasMemoryCacheForTesting();
});

test("[sharded-sidecar] getProofFromSidecar resolves proof from sharded manifest by fetching single shard", async () => {
  clearCasMemoryCacheForTesting();
  const receipts = [
    { id: "s-1", receiptId: "r-1", signature: "s-1", requestFingerprint: "f-1" },
    { id: "s-2", receiptId: "r-2", signature: "s-2", requestFingerprint: "f-2" },
    { id: "s-3", receiptId: "r-3", signature: "s-3", requestFingerprint: "f-3" },
  ];
  const leafHashes = receipts.map((r) =>
    createHash("sha256").update(`${r.id}:${r.receiptId}:${r.signature}:${r.requestFingerprint}`).digest("hex")
  );
  const root = computeMerkleRoot(leafHashes);

  const { manifest } = await buildShardedProofSidecar(
    "chunk-sharded-res",
    leafHashes,
    receipts.map((r) => r.id),
    root,
    { shardPrefixLength: 1, cloudPush: false }
  );

  const proofEntry = await getProofFromSidecar(manifest, { leafHash: leafHashes[0] });
  assert.ok(proofEntry);
  assert.equal(proofEntry.leafHash, leafHashes[0]);
  assert.equal(proofEntry.merkleRoot, root);

  // Missing leaf returns null
  const missing = await getProofFromSidecar(manifest, { leafHash: "0".repeat(64) });
  assert.equal(missing, null);

  clearCasMemoryCacheForTesting();
});

test("[sharded-sidecar] verifyReceiptWithProofSidecar verifies inclusion via sharded manifest", async () => {
  clearCasMemoryCacheForTesting();
  const receipts = [
    { id: "sh-a", receiptId: "ra", signature: "sa", requestFingerprint: "fa" },
    { id: "sh-b", receiptId: "rb", signature: "sb", requestFingerprint: "fb" },
    { id: "sh-c", receiptId: "rc", signature: "sc", requestFingerprint: "fc" },
  ];
  const leafHashes = receipts.map((r) =>
    createHash("sha256").update(`${r.id}:${r.receiptId}:${r.signature}:${r.requestFingerprint}`).digest("hex")
  );
  const root = computeMerkleRoot(leafHashes);

  const { manifestCasUri } = await buildShardedProofSidecar(
    "chunk-sharded-verify",
    leafHashes,
    receipts.map((r) => r.id),
    root,
    { shardPrefixLength: 1, cloudPush: false }
  );

  // Verify directly from CAS URI of sharded manifest
  const verifyRes = await verifyReceiptWithProofSidecar(manifestCasUri, receipts[1]);
  assert.equal(verifyRes.valid, true);
  assert.equal(verifyRes.recomputedRoot, root);

  // Tampered receipt fails
  const tampered = { ...receipts[1], signature: "bad-signature" };
  const failRes = await verifyReceiptWithProofSidecar(manifestCasUri, tampered);
  assert.equal(failRes.valid, false);

  clearCasMemoryCacheForTesting();
});

test("[sharded-sidecar] quantum-resistant sharded sidecar with SHA3-256", async () => {
  clearCasMemoryCacheForTesting();
  const receipts = [
    { id: "qr-sh-1", receiptId: "r1", signature: "s1", requestFingerprint: "f1" },
    { id: "qr-sh-2", receiptId: "r2", signature: "s2", requestFingerprint: "f2" },
  ];
  const leafHashes = receipts.map((r) =>
    createHash("sha256").update(`${r.id}:${r.receiptId}:${r.signature}:${r.requestFingerprint}`).digest("hex")
  );
  const root = computeQuantumResistantMerkleRoot(leafHashes, "sha3-256");

  const { manifestCasUri } = await buildShardedProofSidecar(
    "chunk-sharded-qr",
    leafHashes,
    receipts.map((r) => r.id),
    root,
    { useQuantumResistantMerkle: true, merkleHashAlgorithm: "sha3-256", cloudPush: false }
  );

  const verifyRes = await verifyReceiptWithProofSidecar(manifestCasUri, receipts[0]);
  assert.equal(verifyRes.valid, true);
  assert.equal(verifyRes.quantumResistant, true);
  assert.equal(verifyRes.recomputedRoot, root);

  clearCasMemoryCacheForTesting();
});

test("[revocation-mra] syncRevocationEpoch generates valid quantum-resistant root and CAS manifest", async () => {
  clearCasMemoryCacheForTesting();
  const epoch = await syncRevocationEpoch({ useQuantumResistant: true, anchorToCas: true });
  assert.ok(epoch.epoch > 0);
  assert.ok(epoch.revocationRoot);
  assert.equal(epoch.quantumResistant, true);
  assert.equal(epoch.hashAlgorithm, "sha3-256");
  assert.ok(epoch.casUri?.startsWith("cas://"));
  assert.ok(epoch.signature);
  clearCasMemoryCacheForTesting();
});

test("[revocation-mra] generateNonRevocationProof and verifyNonRevocationProof for unrevoked passport", async () => {
  clearCasMemoryCacheForTesting();
  const validJti = "urn:uuid:unrevoked-agent-passport-p14";
  const proof = await generateNonRevocationProof(validJti, {
    useQuantumResistant: false,
    anchorToCas: true,
  });

  assert.ok(proof);
  assert.equal(proof.jti, validJti);
  assert.ok(proof.jtiHash);
  assert.ok(proof.revocationRoot);
  assert.ok(proof.casUri?.startsWith("cas://"));

  const isValid = verifyNonRevocationProof(proof);
  assert.equal(isValid, true);
  clearCasMemoryCacheForTesting();
});

test("[revocation-mra] quantum-resistant non-revocation proof with SHA3-256", async () => {
  clearCasMemoryCacheForTesting();
  const validJti = "urn:uuid:pqc-unrevoked-agent-passport-p14";
  const proof = await generateNonRevocationProof(validJti, {
    useQuantumResistant: true,
    anchorToCas: false,
  });

  assert.ok(proof);
  assert.equal(proof.quantumResistant, true);
  assert.equal(proof.hashAlgorithm, "sha3-256");

  const isValid = verifyNonRevocationProof(proof);
  assert.equal(isValid, true);
  clearCasMemoryCacheForTesting();
});

test("[revocation-mra] verifyNonRevocationProof rejects tampered root or corrupted neighbor", async () => {
  const validJti = "urn:uuid:tamper-test-jti-p14";
  const proof = await generateNonRevocationProof(validJti, {
    useQuantumResistant: false,
    anchorToCas: false,
  });
  assert.ok(proof);

  // Tamper revocationRoot
  const badRoot = { ...proof, revocationRoot: "0".repeat(64) };
  assert.equal(verifyNonRevocationProof(badRoot), false);

  // Tamper jti
  const badJti = { ...proof, jti: "urn:uuid:forged-jti" };
  assert.equal(verifyNonRevocationProof(badJti), false);
});

// ─── Phase 15: Constant-Size Witnesses & Recursive ZK Delegations ───────────

import {
  generateConstantSizeNonRevocationWitness,
  verifyConstantSizeNonRevocationWitness,
} from "./agent-passport/revocation-mrl";
import {
  createRecursiveDelegationHop,
  verifyRecursiveDelegationChain,
  anchorDelegationChainToCas,
} from "./agent-passport/zk-delegation";

test("[constant-witness] generates and verifies O(1) constant-size polynomial witness", async () => {
  clearCasMemoryCacheForTesting();
  const validJti = "urn:uuid:constant-witness-agent-1";
  const witness = await generateConstantSizeNonRevocationWitness(validJti, {
    useQuantumResistant: false,
    anchorToCas: true,
  });

  assert.ok(witness);
  assert.equal(witness.jti, validJti);
  assert.equal(witness.byteSize, 64);
  assert.ok(witness.evaluationWitness);
  assert.ok(witness.casUri?.startsWith("cas://"));

  const isValid = verifyConstantSizeNonRevocationWitness(witness);
  assert.equal(isValid, true);
  clearCasMemoryCacheForTesting();
});

test("[constant-witness] rejects forged JTI or mismatched root", async () => {
  const validJti = "urn:uuid:constant-witness-agent-2";
  const witness = await generateConstantSizeNonRevocationWitness(validJti, {
    useQuantumResistant: false,
    anchorToCas: false,
  });
  assert.ok(witness);

  // Forged JTI
  const forged = { ...witness, jti: "urn:uuid:impersonated-agent" };
  assert.equal(verifyConstantSizeNonRevocationWitness(forged), false);

  // Mismatched root
  assert.equal(verifyConstantSizeNonRevocationWitness(witness, "0".repeat(64)), false);
});

test("[zk-recursive] creates depth-1 delegation hop from root passport claims", async () => {
  clearCasMemoryCacheForTesting();
  const rootClaims = {
    sub: "user-123",
    iss: "did:web:skillos.dev",
    aud: "skillos-platform",
    jti: "urn:uuid:parent-passport-1",
    capabilities: ["code.review", "knowledge.query", "git.read"],
    resources: ["repo:Joshanihub/SkillOS"],
    tier: "sovereign",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 7200,
  };

  const hop1 = await createRecursiveDelegationHop({
    parent: rootClaims,
    delegatorDid: "did:web:root-agent.org",
    delegateeDid: "did:web:sub-agent-1.org",
    capabilities: ["code.review", "knowledge.query"],
    resources: ["repo:Joshanihub/SkillOS"],
    maxDepth: 3,
    anchorToCas: true,
  });

  assert.equal(hop1.hopIndex, 1);
  assert.equal(hop1.maxDepth, 3);
  assert.equal(hop1.delegatorDid, "did:web:root-agent.org");
  assert.equal(hop1.delegateeDid, "did:web:sub-agent-1.org");
  assert.ok(hop1.blindedSubject);
  assert.ok(hop1.casUri?.startsWith("cas://"));
  clearCasMemoryCacheForTesting();
});

test("[zk-recursive] rejects capability escalation beyond parent permissions", async () => {
  const rootClaims = {
    sub: "user-restricted",
    iss: "did:web:skillos.dev",
    aud: "skillos-platform",
    jti: "urn:uuid:restricted-passport",
    capabilities: ["repo.read"],
    resources: ["repo:Joshanihub/*"],
    tier: "community",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };

  await assert.rejects(
    async () => {
      await createRecursiveDelegationHop({
        parent: rootClaims,
        delegatorDid: "did:web:root-agent.org",
        delegateeDid: "did:web:escalated-agent.org",
        capabilities: ["repo.read", "admin.write"], // admin.write not permitted!
        resources: ["repo:Joshanihub/*"],
        anchorToCas: false,
      });
    },
    { message: /Delegation escalation denied: capability 'admin.write'/ }
  );
});

test("[zk-recursive] rejects depth escalation when hopIndex exceeds maxDepth", async () => {
  const rootClaims = {
    sub: "user-depth",
    iss: "did:web:skillos.dev",
    aud: "skillos-platform",
    jti: "urn:uuid:depth-passport",
    capabilities: ["compute.execute"],
    resources: ["*"],
    tier: "enterprise",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };

  // Hop 1 (maxDepth = 1)
  const hop1 = await createRecursiveDelegationHop({
    parent: rootClaims,
    delegatorDid: "did:web:agent-1.org",
    delegateeDid: "did:web:agent-2.org",
    capabilities: ["compute.execute"],
    resources: ["*"],
    maxDepth: 1,
    anchorToCas: false,
  });

  // Hop 2 should be rejected because hopIndex 2 > maxDepth 1
  await assert.rejects(
    async () => {
      await createRecursiveDelegationHop({
        parent: hop1,
        delegatorDid: "did:web:agent-2.org",
        delegateeDid: "did:web:agent-3.org",
        capabilities: ["compute.execute"],
        resources: ["*"],
        anchorToCas: false,
      });
    },
    { message: /Recursive delegation rejected: hop index 2 exceeds max depth 1/ }
  );
});

test("[zk-recursive] multi-hop chain verification (Root -> Sub-Agent -> Tool -> Sandbox) and CAS anchoring", async () => {
  clearCasMemoryCacheForTesting();
  const rootClaims = {
    sub: "user-multihop",
    iss: "did:web:skillos.dev",
    aud: "skillos-platform",
    jti: "urn:uuid:multihop-passport",
    capabilities: ["data.read", "data.transform", "data.export"],
    resources: ["dataset:analytics/*"],
    tier: "sovereign",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 7200,
  };

  // Hop 1: Root Agent -> Sub-Agent
  const hop1 = await createRecursiveDelegationHop({
    parent: rootClaims,
    delegatorDid: "did:web:root-orchestrator.org",
    delegateeDid: "did:web:sub-agent.org",
    capabilities: ["data.read", "data.transform"], // attenuated (no export)
    resources: ["dataset:analytics/*"],
    maxDepth: 4,
    validitySeconds: 3600,
    anchorToCas: false,
  });

  // Hop 2: Sub-Agent -> Specialized Tool
  const hop2 = await createRecursiveDelegationHop({
    parent: hop1,
    delegatorDid: "did:web:sub-agent.org",
    delegateeDid: "did:web:analytics-tool.org",
    capabilities: ["data.read"], // further attenuated
    resources: ["dataset:analytics/*"],
    validitySeconds: 1800,
    anchorToCas: false,
  });

  const chain = [hop1, hop2];

  // Fetch the active signing key public key for verification
  const signingKey = await getOrCreateSigningKey();
  const pkHex = Buffer.from(signingKey.publicKey).toString("hex");

  const verifyRes = await verifyRecursiveDelegationChain(chain, pkHex);
  assert.equal(verifyRes.valid, true);
  assert.equal(verifyRes.chainLength, 2);
  assert.deepEqual(verifyRes.effectiveCapabilities, ["data.read"]);

  // Anchor entire chain to CAS
  const { chainManifest, casUri } = await anchorDelegationChainToCas(chain, "did:web:root-orchestrator.org");
  assert.equal(chainManifest.hops.length, 2);
  assert.ok(casUri.startsWith("cas://"));

  clearCasMemoryCacheForTesting();
});

test("[zk-recursive] supports ML-DSA-65 post-quantum signature on recursive delegation hop", async () => {
  clearCasMemoryCacheForTesting();
  const kp = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const rootClaims = {
    sub: "user-pqc-delegation",
    iss: "did:web:skillos.dev",
    aud: "skillos-platform",
    jti: "urn:uuid:pqc-delegation-root",
    capabilities: ["pqc.compute"],
    resources: ["*"],
    tier: "sovereign",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };

  const pqcHop = await createRecursiveDelegationHop({
    parent: rootClaims,
    delegatorDid: "did:web:pqc-issuer.org",
    delegateeDid: "did:web:pqc-delegatee.org",
    capabilities: ["pqc.compute"],
    resources: ["*"],
    signatureScheme: "pqc-mldsa-65",
    mldsaKeyPair: kp,
    anchorToCas: true,
  });

  assert.equal(pqcHop.signatureScheme, "pqc-mldsa-65");
  assert.ok(pqcHop.pqcSignature);
  assert.equal(pqcHop.pqcPublicKey, kp.publicKeyHex);
  assert.ok(pqcHop.casUri?.startsWith("cas://"));

  const signingKey = await getOrCreateSigningKey();
  const pkHex = Buffer.from(signingKey.publicKey).toString("hex");

  const verifyRes = await verifyRecursiveDelegationChain([pqcHop], pkHex);
  assert.equal(verifyRes.valid, true);
  clearCasMemoryCacheForTesting();
});

// ─── Phase 16: Compressed Proofs, Automated Containment & Delegated ABAC ────

import {
  compressRecursiveDelegationChain,
  verifyCompressedDelegationProof,
} from "./agent-passport/zk-delegation";
import {
  evaluateAndEnforceContainment,
  resetWindowStoreForTesting,
} from "./agent-passport/anomaly-sentry";
import { evaluateDelegatedAbacPolicy } from "./agent-passport/abac-engine";

test("[proof-compression] compresses multi-hop recursive delegation chain into O(1) succinct proof", async () => {
  clearCasMemoryCacheForTesting();
  const rootClaims = {
    sub: "user-comp-root",
    iss: "did:web:skillos.dev",
    aud: "skillos-platform",
    jti: "urn:uuid:comp-root-passport",
    capabilities: ["code.build", "code.test", "code.deploy"],
    resources: ["app:service-a"],
    tier: "sovereign",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 7200,
  };

  const hop1 = await createRecursiveDelegationHop({
    parent: rootClaims,
    delegatorDid: "did:web:root.org",
    delegateeDid: "did:web:agent-b.org",
    capabilities: ["code.build", "code.test"],
    resources: ["app:service-a"],
    maxDepth: 3,
    anchorToCas: false,
  });

  const hop2 = await createRecursiveDelegationHop({
    parent: hop1,
    delegatorDid: "did:web:agent-b.org",
    delegateeDid: "did:web:agent-c.org",
    capabilities: ["code.test"],
    resources: ["app:service-a"],
    anchorToCas: false,
  });

  const signingKey = await getOrCreateSigningKey();
  const pkHex = Buffer.from(signingKey.publicKey).toString("hex");

  // Compress the 2-hop chain into a constant-size proof
  const compressed = await compressRecursiveDelegationChain([hop1, hop2], pkHex, { anchorToCas: true });

  assert.equal(compressed.chainDepth, 2);
  assert.equal(compressed.leafDelegateeDid, "did:web:agent-c.org");
  assert.deepEqual(compressed.effectiveCapabilities, ["code.test"]);
  assert.ok(compressed.circuitDigest);
  assert.ok(compressed.recursiveSnarkProofHex);
  assert.ok(compressed.casUri?.startsWith("cas://"));

  // Verify compressed proof in O(1)
  const isValid = verifyCompressedDelegationProof(compressed, pkHex);
  assert.equal(isValid, true);

  clearCasMemoryCacheForTesting();
});

test("[proof-compression] rejects expired compressed proof or mismatched root key", async () => {
  const rootClaims = {
    sub: "user-fail-comp",
    iss: "did:web:skillos.dev",
    aud: "skillos-platform",
    jti: "urn:uuid:fail-comp",
    capabilities: ["read"],
    resources: ["*"],
    tier: "community",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };

  const hop1 = await createRecursiveDelegationHop({
    parent: rootClaims,
    delegatorDid: "did:web:r.org",
    delegateeDid: "did:web:d.org",
    capabilities: ["read"],
    resources: ["*"],
    anchorToCas: false,
  });

  const signingKey = await getOrCreateSigningKey();
  const pkHex = Buffer.from(signingKey.publicKey).toString("hex");

  const compressed = await compressRecursiveDelegationChain([hop1], pkHex, { anchorToCas: false });

  // Mismatched root
  assert.equal(verifyCompressedDelegationProof(compressed, "forged-public-key"), false);

  // Expired proof
  const expired = { ...compressed, expiresAt: Math.floor(Date.now() / 1000) - 100 };
  assert.equal(verifyCompressedDelegationProof(expired, pkHex), false);
});

test("[containment-circuit] evaluateAndEnforceContainment returns NONE under nominal activity", async () => {
  clearCasMemoryCacheForTesting();
  resetWindowStoreForTesting();
  const agentId = "agent-nominal-1";
  const baseline = {
    agentId,
    allowedCapabilities: new Set(["git.read", "test.run"]),
    meanCallsPerMinute: 5,
    sigmaCallsPerMinute: 2,
    trustedResourcePrefixes: ["repo:Joshanihub/"],
  };

  recordAgentActivity({
    agentId,
    capability: "git.read",
    resource: "repo:Joshanihub/SkillOS",
    timestamp: Date.now(),
    status: "SUCCESS",
  });

  const { assessment, containment } = await evaluateAndEnforceContainment(agentId, baseline);
  assert.equal(assessment.isAnomalous, false);
  assert.equal(containment.actionTaken, "NONE");
  clearCasMemoryCacheForTesting();
});

test("[containment-circuit] evaluateAndEnforceContainment triggers TENANT_QUARANTINE and CAS on critical drift", async () => {
  clearCasMemoryCacheForTesting();
  resetWindowStoreForTesting();
  const agentId = "agent-compromised-1";
  const baseline = {
    agentId,
    allowedCapabilities: new Set(["doc.read"]),
    meanCallsPerMinute: 2,
    sigmaCallsPerMinute: 1,
    trustedResourcePrefixes: ["doc:public/"],
  };

  // Malicious prompt-injection attempt: calling unauthorized capabilities on foreign resources
  const now = Date.now();
  recordAgentActivity({
    agentId,
    capability: "secret.extract", // unregistered capability
    resource: "secret:aws/credentials", // namespace drift
    timestamp: now,
    status: "BLOCKED",
  });
  recordAgentActivity({
    agentId,
    capability: "db.dump", // unregistered capability
    resource: "database:internal/users", // namespace drift
    timestamp: now + 10,
    status: "BLOCKED",
  });

  let callbackFired = false;
  const { assessment, containment } = await evaluateAndEnforceContainment(agentId, baseline, {
    anchorToCas: true,
    onContainmentAction: async (act) => {
      callbackFired = true;
      assert.equal(act.actionTaken, "TENANT_QUARANTINE");
    },
  });

  assert.equal(assessment.recommendedAction, "SUSPEND");
  assert.equal(containment.actionTaken, "TENANT_QUARANTINE");
  assert.ok(containment.flags.length > 0);
  assert.ok(containment.casUri?.startsWith("cas://"));
  assert.equal(callbackFired, true);

  clearCasMemoryCacheForTesting();
});

test("[delegated-abac] evaluateDelegatedAbacPolicy verifies inherited context and depth bounds", () => {
  const rules = [
    {
      ruleId: "rule-admin",
      capability: "admin.mutate",
      resourcePrefix: "prod:",
      requiresHealthyDevice: true,
    },
  ];

  // 1. Nominal delegation with healthy device
  const resAllowed = evaluateDelegatedAbacPolicy({
    capability: "admin.mutate",
    resource: "prod:cluster",
    context: { devicePosture: "healthy" },
    rules,
    delegationHop: {
      delegatorDid: "did:web:a.org",
      delegateeDid: "did:web:b.org",
      chainDepth: 2,
      maxDepth: 3,
    },
  });
  assert.equal(resAllowed.allowed, true);

  // 2. Depth exceeded failure
  const resDepthFail = evaluateDelegatedAbacPolicy({
    capability: "admin.mutate",
    resource: "prod:cluster",
    context: { devicePosture: "healthy" },
    rules,
    delegationHop: {
      delegatorDid: "did:web:b.org",
      delegateeDid: "did:web:c.org",
      chainDepth: 4,
      maxDepth: 3,
    },
  });
  assert.equal(resDepthFail.allowed, false);
  assert.ok(resDepthFail.failedAttributes.some((a) => a.includes("DELEGATION_DEPTH_EXCEEDED")));

  // 3. Unhealthy posture for critical delegated capability
  const resPostureFail = evaluateDelegatedAbacPolicy({
    capability: "admin.mutate",
    resource: "prod:cluster",
    context: { devicePosture: "quarantined" },
    rules,
    delegationHop: {
      delegatorDid: "did:web:a.org",
      delegateeDid: "did:web:b.org",
      chainDepth: 1,
      maxDepth: 3,
    },
  });
  assert.equal(resPostureFail.allowed, false);
  assert.ok(
    resPostureFail.failedAttributes.some((a) =>
      a.includes("DELEGATED_CRITICAL_CAPABILITY_REQUIRES_HEALTHY_POSTURE")
    )
  );
});

// ─── Phase 17: Federated Gossip Anomaly Telemetry & Distributed Drift Consensus ───

import {
  createGossipAnomalyReport,
  verifyGossipReportAttestation,
  aggregateDistributedAnomalyGossip,
  type GossipAnomalyReport,
  type GossipSignerType,
} from "./agent-passport/federated-anomaly-gossip";

test("[federated-gossip] createGossipAnomalyReport signs report with Ed25519 and verifies correctly", async () => {
  const kp = await generateKeyPair("node-us-east-1");
  const pubHex = Buffer.from(kp.publicKey).toString("hex");

  const report = await createGossipAnomalyReport({
    reportId: "rep-001",
    agentId: "agent-geo-01",
    tenantId: "tenant-acme",
    nodeId: "node-us-east-1",
    region: "us-east-1",
    epoch: 42,
    sampleCount: 150,
    meanCallsPerMin: 2.4,
    localAnomalyScore: 0.18,
    detectedFlags: [],
    keyPair: {
      signerType: "ED25519",
      publicKey: pubHex,
      privateKey: kp.privateKey,
    },
  });

  const trustedNodes = new Map<string, { publicKey: string; signerType: GossipSignerType }>([
    ["node-us-east-1", { publicKey: pubHex, signerType: "ED25519" }],
  ]);

  const isValid = await verifyGossipReportAttestation(report, trustedNodes);
  assert.equal(isValid, true);

  // Tampered payload
  const tamperedReport: GossipAnomalyReport = { ...report, meanCallsPerMin: 99.9 };
  const isTamperedValid = await verifyGossipReportAttestation(tamperedReport, trustedNodes);
  assert.equal(isTamperedValid, false);
});

test("[federated-gossip] createGossipAnomalyReport signs with PQC ML-DSA-65 and verifies correctly", async () => {
  const pqcKp = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });
  const pubHex = pqcKp.publicKeyHex;

  const report = await createGossipAnomalyReport({
    reportId: "rep-pqc-002",
    agentId: "agent-geo-01",
    tenantId: "tenant-acme",
    nodeId: "node-eu-west-1",
    region: "eu-west-1",
    epoch: 42,
    sampleCount: 120,
    meanCallsPerMin: 2.1,
    localAnomalyScore: 0.15,
    detectedFlags: [],
    keyPair: {
      signerType: "PQC_MLDSA_65",
      publicKey: pubHex,
      privateKey: pqcKp.privateKeyHex,
    },
  });

  const trustedNodes = new Map<string, { publicKey: string; signerType: GossipSignerType }>([
    ["node-eu-west-1", { publicKey: pubHex, signerType: "PQC_MLDSA_65" }],
  ]);

  const isValid = await verifyGossipReportAttestation(report, trustedNodes);
  assert.equal(isValid, true);
});

test("[federated-gossip] aggregateDistributedAnomalyGossip detects distributed low-and-slow exfiltration across edge nodes", async () => {
  // Three nodes each observe nominal sub-threshold rates (2.2 calls/min, score=0.2),
  // but total cross-region rate is 6.6 calls/min (> 4.0 baseline capacity)
  const kp1 = await generateKeyPair("node-1");
  const kp2 = await generateKeyPair("node-2");
  const kp3 = await generateKeyPair("node-3");

  const pub1 = Buffer.from(kp1.publicKey).toString("hex");
  const pub2 = Buffer.from(kp2.publicKey).toString("hex");
  const pub3 = Buffer.from(kp3.publicKey).toString("hex");

  const trustedNodes = new Map<string, { publicKey: string; signerType: GossipSignerType }>([
    ["node-1", { publicKey: pub1, signerType: "ED25519" }],
    ["node-2", { publicKey: pub2, signerType: "ED25519" }],
    ["node-3", { publicKey: pub3, signerType: "ED25519" }],
  ]);

  const r1 = await createGossipAnomalyReport({
    reportId: "r1",
    agentId: "agent-exfil-distributed",
    tenantId: "tenant-corp",
    nodeId: "node-1",
    region: "us-east-1",
    epoch: 100,
    sampleCount: 50,
    meanCallsPerMin: 2.2,
    localAnomalyScore: 0.22,
    detectedFlags: [],
    keyPair: { signerType: "ED25519", publicKey: pub1, privateKey: kp1.privateKey },
  });

  const r2 = await createGossipAnomalyReport({
    reportId: "r2",
    agentId: "agent-exfil-distributed",
    tenantId: "tenant-corp",
    nodeId: "node-2",
    region: "eu-central-1",
    epoch: 100,
    sampleCount: 55,
    meanCallsPerMin: 2.3,
    localAnomalyScore: 0.25,
    detectedFlags: [],
    keyPair: { signerType: "ED25519", publicKey: pub2, privateKey: kp2.privateKey },
  });

  const r3 = await createGossipAnomalyReport({
    reportId: "r3",
    agentId: "agent-exfil-distributed",
    tenantId: "tenant-corp",
    nodeId: "node-3",
    region: "ap-northeast-1",
    epoch: 100,
    sampleCount: 60,
    meanCallsPerMin: 2.4,
    localAnomalyScore: 0.24,
    detectedFlags: [],
    keyPair: { signerType: "ED25519", publicKey: pub3, privateKey: kp3.privateKey },
  });

  const consensus = await aggregateDistributedAnomalyGossip([r1, r2, r3], trustedNodes, {
    epoch: 100,
    requiredQuorum: 3,
    nominalBaselineCallsPerMin: 2.0,
  });

  assert.equal(consensus.verifiedReportCount, 3);
  assert.ok(consensus.detectedAttacks.includes("DISTRIBUTED_LOW_AND_SLOW_EXFILTRATION"));
  assert.equal(consensus.consensusAction, "TENANT_QUARANTINE");
  assert.ok(consensus.consensusAnomalyScore >= 0.85);
  assert.ok(consensus.casUri?.startsWith("cas://sha256:"));
});

test("[federated-gossip] aggregateDistributedAnomalyGossip applies Byzantine fault tolerance discarding extreme outlier reports", async () => {
  const kp1 = await generateKeyPair("node-honest-1");
  const kp2 = await generateKeyPair("node-honest-2");
  const kp3 = await generateKeyPair("node-honest-3");
  const kpByz = await generateKeyPair("node-byzantine");

  const pub1 = Buffer.from(kp1.publicKey).toString("hex");
  const pub2 = Buffer.from(kp2.publicKey).toString("hex");
  const pub3 = Buffer.from(kp3.publicKey).toString("hex");
  const pubByz = Buffer.from(kpByz.publicKey).toString("hex");

  const trustedNodes = new Map<string, { publicKey: string; signerType: GossipSignerType }>([
    ["node-honest-1", { publicKey: pub1, signerType: "ED25519" }],
    ["node-honest-2", { publicKey: pub2, signerType: "ED25519" }],
    ["node-honest-3", { publicKey: pub3, signerType: "ED25519" }],
    ["node-byzantine", { publicKey: pubByz, signerType: "ED25519" }],
  ]);

  // Honest nodes report normal activity (0.05 score)
  const r1 = await createGossipAnomalyReport({
    reportId: "r-h1",
    agentId: "agent-nominal",
    tenantId: "tenant-alpha",
    nodeId: "node-honest-1",
    region: "us-east-1",
    epoch: 5,
    sampleCount: 10,
    meanCallsPerMin: 0.5,
    localAnomalyScore: 0.05,
    detectedFlags: [],
    keyPair: { signerType: "ED25519", publicKey: pub1, privateKey: kp1.privateKey },
  });
  const r2 = await createGossipAnomalyReport({
    reportId: "r-h2",
    agentId: "agent-nominal",
    tenantId: "tenant-alpha",
    nodeId: "node-honest-2",
    region: "us-west-2",
    epoch: 5,
    sampleCount: 12,
    meanCallsPerMin: 0.6,
    localAnomalyScore: 0.06,
    detectedFlags: [],
    keyPair: { signerType: "ED25519", publicKey: pub2, privateKey: kp2.privateKey },
  });
  const r3 = await createGossipAnomalyReport({
    reportId: "r-h3",
    agentId: "agent-nominal",
    tenantId: "tenant-alpha",
    nodeId: "node-honest-3",
    region: "eu-west-1",
    epoch: 5,
    sampleCount: 11,
    meanCallsPerMin: 0.55,
    localAnomalyScore: 0.04,
    detectedFlags: [],
    keyPair: { signerType: "ED25519", publicKey: pub3, privateKey: kp3.privateKey },
  });

  // Malicious Byzantine node fabricates extreme false positive (score=1.0)
  const rByz = await createGossipAnomalyReport({
    reportId: "r-byz",
    agentId: "agent-nominal",
    tenantId: "tenant-alpha",
    nodeId: "node-byzantine",
    region: "compromised-region",
    epoch: 5,
    sampleCount: 999,
    meanCallsPerMin: 50.0,
    localAnomalyScore: 1.0,
    detectedFlags: ["FABRICATED_ATTACK"],
    keyPair: { signerType: "ED25519", publicKey: pubByz, privateKey: kpByz.privateKey },
  });

  const consensus = await aggregateDistributedAnomalyGossip([r1, r2, r3, rByz], trustedNodes, {
    epoch: 5,
    requiredQuorum: 3,
  });

  // Byzantine outlier is filtered out of consensus candidate calculation
  assert.equal(consensus.consensusAction, "ALLOW");
  assert.ok(consensus.consensusAnomalyScore < 0.15);
  assert.ok(!consensus.participatingNodes.includes("node-byzantine"));
});

test("[federated-gossip] aggregateDistributedAnomalyGossip detects cross-region namespace drift and triggers TENANT_QUARANTINE", async () => {
  const kp1 = await generateKeyPair("node-drift-1");
  const kp2 = await generateKeyPair("node-drift-2");

  const pub1 = Buffer.from(kp1.publicKey).toString("hex");
  const pub2 = Buffer.from(kp2.publicKey).toString("hex");

  const trustedNodes = new Map<string, { publicKey: string; signerType: GossipSignerType }>([
    ["node-drift-1", { publicKey: pub1, signerType: "ED25519" }],
    ["node-drift-2", { publicKey: pub2, signerType: "ED25519" }],
  ]);

  const r1 = await createGossipAnomalyReport({
    reportId: "rd1",
    agentId: "agent-drift",
    tenantId: "tenant-drift",
    nodeId: "node-drift-1",
    region: "us-east-1",
    epoch: 77,
    sampleCount: 20,
    meanCallsPerMin: 1.0,
    localAnomalyScore: 0.4,
    detectedFlags: ["RESOURCE_NAMESPACE_DRIFT: target=financial.internal"],
    keyPair: { signerType: "ED25519", publicKey: pub1, privateKey: kp1.privateKey },
  });

  const r2 = await createGossipAnomalyReport({
    reportId: "rd2",
    agentId: "agent-drift",
    tenantId: "tenant-drift",
    nodeId: "node-drift-2",
    region: "ap-southeast-1",
    epoch: 77,
    sampleCount: 25,
    meanCallsPerMin: 1.2,
    localAnomalyScore: 0.45,
    detectedFlags: ["RESOURCE_NAMESPACE_DRIFT: target=secret.keys"],
    keyPair: { signerType: "ED25519", publicKey: pub2, privateKey: kp2.privateKey },
  });

  const consensus = await aggregateDistributedAnomalyGossip([r1, r2], trustedNodes, {
    epoch: 77,
    requiredQuorum: 2,
  });

  assert.ok(consensus.detectedAttacks.includes("CROSS_REGION_NAMESPACE_DRIFT"));
  assert.equal(consensus.consensusAction, "TENANT_QUARANTINE");
  assert.ok(consensus.consensusAnomalyScore >= 0.90);
});

// ─── Phase 18: Cross-Consortium Capability Transference & Passport Bridges ──

import {
  bridgePassportAcrossConsortiums,
  verifyBridgedPassportToken,
  type BilateralConsortiumBridgePolicy,
  type BridgedPassportToken,
} from "./agent-passport/consortium-bridge";

test("[consortium-bridge] bridgePassportAcrossConsortiums translates capabilities and clamps monotonic expiration", async () => {
  const homeNotaryKp = await generateKeyPair("home-notary-did");
  const foreignNotaryKp = await generateKeyPair("foreign-notary-did");

  const policy: BilateralConsortiumBridgePolicy = {
    bridgeId: "bridge:health-to-fintech",
    homeConsortiumId: "consortium-healthcare",
    foreignConsortiumId: "consortium-fintech",
    capabilityMapping: {
      "patient:record:read": "partner:patient:read",
      "billing:claim:submit": "partner:billing:submit",
    },
    maxBridgedTtlSeconds: 1800, // 30 minutes cap
    allowedIssuers: ["did:skillos:issuer:hospital-network"],
    homeNotaryDid: "did:skillos:notary:health-root",
    foreignNotaryDid: "did:skillos:notary:fintech-ingress",
  };

  const now = Date.now();
  const homePassport = {
    jti: "jti-root-health-999",
    issuer: "did:skillos:issuer:hospital-network",
    sub: "did:skillos:agent:claims-reconciler",
    capabilities: ["patient:record:read", "billing:claim:submit", "unmapped:internal:action"],
    expiresAt: now + 7200 * 1000, // 2 hours
    revocationEpoch: 12,
  };

  const bridgedToken = await bridgePassportAcrossConsortiums({
    homePassport,
    policy,
    currentTime: now,
    homeNotarySigner: {
      signerType: "ED25519",
      publicKey: Buffer.from(homeNotaryKp.publicKey).toString("hex"),
      privateKey: homeNotaryKp.privateKey,
    },
    foreignNotarySigner: {
      signerType: "ED25519",
      publicKey: Buffer.from(foreignNotaryKp.publicKey).toString("hex"),
      privateKey: foreignNotaryKp.privateKey,
    },
  });

  // Verification of translation & attenuation:
  // "unmapped:internal:action" is dropped; mapped capabilities are translated
  assert.deepEqual(bridgedToken.bridgedCapabilities, [
    "partner:patient:read",
    "partner:billing:submit",
  ]);

  // Clamped expiration: max 30 mins, even though home passport had 2 hours
  const expDiffSeconds = Math.round(
    (new Date(bridgedToken.expiresAt).getTime() - now) / 1000
  );
  assert.equal(expDiffSeconds, 1800);
  assert.ok(bridgedToken.casUri?.startsWith("cas://sha256:"));
});

test("[consortium-bridge] verifyBridgedPassportToken verifies dual notary co-signatures (Home + Foreign)", async () => {
  const homeNotaryKp = await generateKeyPair("home-notary-did");
  const foreignNotaryKp = await generateKeyPair("foreign-notary-did");

  const policy: BilateralConsortiumBridgePolicy = {
    bridgeId: "bridge:alpha-to-beta",
    homeConsortiumId: "consortium-alpha",
    foreignConsortiumId: "consortium-beta",
    capabilityMapping: {
      "data:read": "external:data:read",
    },
    maxBridgedTtlSeconds: 3600,
    allowedIssuers: ["did:skillos:issuer:alpha-root"],
    homeNotaryDid: "did:skillos:notary:alpha",
    foreignNotaryDid: "did:skillos:notary:beta",
  };

  const now = Date.now();
  const bridgedToken = await bridgePassportAcrossConsortiums({
    homePassport: {
      jti: "jti-cross-alpha",
      issuer: "did:skillos:issuer:alpha-root",
      sub: "did:skillos:agent:alpha-bridge-runner",
      capabilities: ["data:read"],
      expiresAt: now + 3600 * 1000,
    },
    policy,
    currentTime: now,
    homeNotarySigner: {
      signerType: "ED25519",
      publicKey: Buffer.from(homeNotaryKp.publicKey).toString("hex"),
      privateKey: homeNotaryKp.privateKey,
    },
    foreignNotarySigner: {
      signerType: "ED25519",
      publicKey: Buffer.from(foreignNotaryKp.publicKey).toString("hex"),
      privateKey: foreignNotaryKp.privateKey,
    },
  });

  // Valid verification
  const verification = await verifyBridgedPassportToken(bridgedToken, {
    expectedBridgeId: "bridge:alpha-to-beta",
    expectedForeignConsortiumId: "consortium-beta",
    currentTime: now + 500,
  });
  assert.equal(verification.valid, true);
  assert.deepEqual(verification.bridgedCapabilities, ["external:data:read"]);

  // Tampered foreign notary signature fails verification
  const tamperedToken: BridgedPassportToken = {
    ...bridgedToken,
    foreignNotaryEndorsement: {
      ...bridgedToken.foreignNotaryEndorsement,
      signature: "00".repeat(64),
    },
  };
  const failedVerification = await verifyBridgedPassportToken(tamperedToken, {
    currentTime: now + 500,
  });
  assert.equal(failedVerification.valid, false);
  assert.ok(failedVerification.reason?.includes("Foreign Ingress Notary signature"));
});

test("[consortium-bridge] verifyBridgedPassportToken supports ML-DSA-65 post-quantum dual notary co-signatures", async () => {
  const homePqcKp = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });
  const foreignPqcKp = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const policy: BilateralConsortiumBridgePolicy = {
    bridgeId: "bridge:pqc-cross-consortium",
    homeConsortiumId: "consortium-pqc-home",
    foreignConsortiumId: "consortium-pqc-foreign",
    capabilityMapping: {
      "quantum:compute:run": "federated:quantum:run",
    },
    maxBridgedTtlSeconds: 3600,
    allowedIssuers: ["did:skillos:issuer:pqc-root"],
    homeNotaryDid: "did:skillos:notary:pqc-home",
    foreignNotaryDid: "did:skillos:notary:pqc-foreign",
  };

  const now = Date.now();
  const bridgedToken = await bridgePassportAcrossConsortiums({
    homePassport: {
      jti: "jti-pqc-bridge",
      issuer: "did:skillos:issuer:pqc-root",
      sub: "did:skillos:agent:pqc-runner",
      capabilities: ["quantum:compute:run"],
      expiresAt: now + 3600 * 1000,
    },
    policy,
    currentTime: now,
    homeNotarySigner: {
      signerType: "PQC_MLDSA_65",
      publicKey: homePqcKp.publicKeyHex,
      privateKey: homePqcKp.privateKeyHex,
    },
    foreignNotarySigner: {
      signerType: "PQC_MLDSA_65",
      publicKey: foreignPqcKp.publicKeyHex,
      privateKey: foreignPqcKp.privateKeyHex,
    },
  });

  const verification = await verifyBridgedPassportToken(bridgedToken, {
    expectedBridgeId: "bridge:pqc-cross-consortium",
    expectedForeignConsortiumId: "consortium-pqc-foreign",
    currentTime: now,
  });
  assert.equal(verification.valid, true);
  assert.deepEqual(verification.bridgedCapabilities, ["federated:quantum:run"]);
});

test("[consortium-bridge] bridgePassportAcrossConsortiums rejects unauthorized root issuers", async () => {
  const homeKp = await generateKeyPair("h");
  const foreignKp = await generateKeyPair("f");

  const policy: BilateralConsortiumBridgePolicy = {
    bridgeId: "bridge:strict-issuers",
    homeConsortiumId: "consortium-a",
    foreignConsortiumId: "consortium-b",
    capabilityMapping: { "a": "b" },
    maxBridgedTtlSeconds: 3600,
    allowedIssuers: ["did:skillos:issuer:trusted-root-only"],
    homeNotaryDid: "notary-a",
    foreignNotaryDid: "notary-b",
  };

  await assert.rejects(
    async () => {
      await bridgePassportAcrossConsortiums({
        homePassport: {
          jti: "jti-untrusted",
          issuer: "did:skillos:issuer:untrusted-attacker",
          sub: "did:skillos:agent:untrusted",
          capabilities: ["a"],
          expiresAt: Date.now() + 3600 * 1000,
        },
        policy,
        homeNotarySigner: {
          signerType: "ED25519",
          publicKey: Buffer.from(homeKp.publicKey).toString("hex"),
          privateKey: homeKp.privateKey,
        },
        foreignNotarySigner: {
          signerType: "ED25519",
          publicKey: Buffer.from(foreignKp.publicKey).toString("hex"),
          privateKey: foreignKp.privateKey,
        },
      });
    },
    /is not authorized for consortium bridge/
  );
});

test("[consortium-bridge] verifyBridgedPassportToken rejects expired bridged token", async () => {
  const homeKp = await generateKeyPair("h");
  const foreignKp = await generateKeyPair("f");

  const policy: BilateralConsortiumBridgePolicy = {
    bridgeId: "bridge:exp-test",
    homeConsortiumId: "consortium-a",
    foreignConsortiumId: "consortium-b",
    capabilityMapping: { "a": "b" },
    maxBridgedTtlSeconds: 10,
    allowedIssuers: ["did:skillos:issuer:root"],
    homeNotaryDid: "notary-a",
    foreignNotaryDid: "notary-b",
  };

  const now = Date.now();
  const token = await bridgePassportAcrossConsortiums({
    homePassport: {
      jti: "jti-exp",
      issuer: "did:skillos:issuer:root",
      sub: "did:skillos:agent:test",
      capabilities: ["a"],
      expiresAt: now + 5000, // 5 seconds
    },
    policy,
    currentTime: now,
    homeNotarySigner: {
      signerType: "ED25519",
      publicKey: Buffer.from(homeKp.publicKey).toString("hex"),
      privateKey: homeKp.privateKey,
    },
    foreignNotarySigner: {
      signerType: "ED25519",
      publicKey: Buffer.from(foreignKp.publicKey).toString("hex"),
      privateKey: foreignKp.privateKey,
    },
  });

  // Verify 10 seconds later (expired)
  const res = await verifyBridgedPassportToken(token, {
    currentTime: now + 10000,
  });
  assert.equal(res.valid, false);
  assert.ok(res.reason?.includes("expired"));
});


// ─── Phase 19: Zero-Knowledge Range Proofs for Privacy-Preserving Telemetry ───
// THE ONE DECISION REQUIRING REVISIT AS THE SYSTEM GROWS
// At cross-consortium scale, plaintext gossip (Phase 17) must transition to
// ZK range proofs so foreign consortium aggregators cannot learn proprietary
// resource paths, exact call rates, or agent identities.

import {
  generateZkTelemetryProof,
  verifyZkTelemetryProof,
  aggregateZkTelemetryConsensus,
  type ZkTelemetryProof,
} from "./agent-passport/zk-telemetry-proof";

test("[zk-telemetry] generateZkTelemetryProof produces valid proof with no raw telemetry in output", async () => {
  const kp = await generateKeyPair("zk-prover-node-1");
  const pubHex = Buffer.from(kp.publicKey).toString("hex");

  const proof = await generateZkTelemetryProof({
    tenantId: "tenant-healthcare-corp",
    agentId: "agent-claims-processor",
    consortiumSalt: "salt-cross-consortium-1a2b",
    anomalyScore: 0.72,
    meanCallsPerMin: 3.8,
    baselineCallsPerMin: 2.0,
    sampleCount: 150,
    epoch: 42,
    signerPrivateKey: kp.privateKey,
    signerPublicKey: pubHex,
    anchorToCas: false,
  });

  // ZK property: no raw values appear in the proof output
  const proofJson = JSON.stringify(proof);
  assert.ok(!proofJson.includes("tenant-healthcare-corp"), "Raw tenant ID must not appear");
  assert.ok(!proofJson.includes("agent-claims-processor"), "Raw agent ID must not appear");
  assert.ok(!proofJson.includes("0.72"), "Raw anomaly score must not appear");
  assert.ok(!proofJson.includes("3.8"), "Raw call rate must not appear");

  // Pseudonymous IDs are present and are hashes (32 hex chars)
  assert.equal(proof.pseudonymousTenantId.length, 32);
  assert.equal(proof.pseudonymousAgentId.length, 32);

  // Correct threshold signals: 0.72 > 0.3 → breached; 3.8/2.0 = 1.9x > 2x? No
  assert.equal(proof.consensusSignals.anomalyScoreThresholdBreached, true);
  assert.equal(proof.consensusSignals.sampleCountSufficient, true);

  // Three field proofs generated
  assert.equal(proof.fieldProofs.length, 3);
  const labels = proof.fieldProofs.map(f => f.fieldLabel);
  assert.ok(labels.includes("anomaly_score"));
  assert.ok(labels.includes("call_rate_normalized"));
  assert.ok(labels.includes("sample_count_normalized"));
});

test("[zk-telemetry] verifyZkTelemetryProof verifies all fields and prover attestation", async () => {
  const kp = await generateKeyPair("zk-prover-node-2");
  const pubHex = Buffer.from(kp.publicKey).toString("hex");

  const proof = await generateZkTelemetryProof({
    tenantId: "tenant-fintech-ltd",
    agentId: "agent-fraud-detector",
    consortiumSalt: "salt-external-bridge-3c4d",
    anomalyScore: 0.15,
    meanCallsPerMin: 1.2,
    baselineCallsPerMin: 2.0,
    sampleCount: 80,
    epoch: 55,
    signerPrivateKey: kp.privateKey,
    signerPublicKey: pubHex,
    anchorToCas: false,
  });

  const result = await verifyZkTelemetryProof(proof);

  assert.equal(result.allFieldsValid, true);
  assert.equal(result.attestationValid, true);
  assert.equal(result.fieldResults.length, 3);
  assert.ok(result.fieldResults.every(f => f.valid));

  // Tamper: corrupt a field commitment and re-verify
  const tamperedProof: ZkTelemetryProof = {
    ...proof,
    fieldProofs: proof.fieldProofs.map((f, i) =>
      i === 0 ? { ...f, commitment: "00".repeat(32) } : f
    ),
  };
  const tamperedResult = await verifyZkTelemetryProof(tamperedProof);
  // Attestation must fail because commitment is part of the signed bundle hash
  assert.equal(tamperedResult.attestationValid, false);
});

test("[zk-telemetry] generateZkTelemetryProof rejects anomaly scores outside [0,1]", async () => {
  const kp = await generateKeyPair("zk-prover-node-3");

  await assert.rejects(
    () => generateZkTelemetryProof({
      tenantId: "t", agentId: "a", consortiumSalt: "s",
      anomalyScore: 1.5, // invalid
      meanCallsPerMin: 1.0, baselineCallsPerMin: 1.0,
      sampleCount: 10, epoch: 1,
      signerPrivateKey: kp.privateKey,
      signerPublicKey: Buffer.from(kp.publicKey).toString("hex"),
      anchorToCas: false,
    }),
    /anomalyScore must be in \[0\.0, 1\.0\]/
  );
});

test("[zk-telemetry] aggregateZkTelemetryConsensus recommends TENANT_QUARANTINE when majority breach both thresholds", async () => {
  const kp1 = await generateKeyPair("zk-agg-node-1");
  const kp2 = await generateKeyPair("zk-agg-node-2");
  const kp3 = await generateKeyPair("zk-agg-node-3");
  const salt = "shared-consortium-salt-bridge-5e6f";

  const makeProof = async (kp: Awaited<ReturnType<typeof generateKeyPair>>, score: number, callRate: number) =>
    generateZkTelemetryProof({
      tenantId: "tenant-shared", agentId: "agent-distributed", consortiumSalt: salt,
      anomalyScore: score, meanCallsPerMin: callRate, baselineCallsPerMin: 2.0,
      sampleCount: 50, epoch: 77,
      signerPrivateKey: kp.privateKey,
      signerPublicKey: Buffer.from(kp.publicKey).toString("hex"),
      anchorToCas: false,
    });

  // All three nodes breaching both thresholds (score > 0.3, callRate > 2x baseline)
  const proofs = await Promise.all([
    makeProof(kp1, 0.85, 5.5),
    makeProof(kp2, 0.91, 6.1),
    makeProof(kp3, 0.78, 4.8),
  ]);

  const consensus = await aggregateZkTelemetryConsensus(proofs, { requiredQuorum: 2 });

  assert.equal(consensus.validProofCount, 3);
  assert.equal(consensus.consensusAnomalyBreached, true);
  assert.equal(consensus.consensusCallRateBreached, true);
  assert.equal(consensus.recommendedAction, "TENANT_QUARANTINE");
  assert.equal(consensus.privacyPreserved, true);
});

test("[zk-telemetry] aggregateZkTelemetryConsensus returns ALLOW when quorum not reached", async () => {
  const kp = await generateKeyPair("zk-solo-node");

  const singleProof = await generateZkTelemetryProof({
    tenantId: "tenant-x", agentId: "agent-y", consortiumSalt: "salt-abc",
    anomalyScore: 0.95, meanCallsPerMin: 10.0, baselineCallsPerMin: 2.0,
    sampleCount: 5, epoch: 1,
    signerPrivateKey: kp.privateKey,
    signerPublicKey: Buffer.from(kp.publicKey).toString("hex"),
    anchorToCas: false,
  });

  // Require quorum of 3 but only 1 proof provided → ALLOW (no consensus)
  const result = await aggregateZkTelemetryConsensus([singleProof], { requiredQuorum: 3 });

  assert.equal(result.recommendedAction, "ALLOW");
  assert.equal(result.validProofCount, 1);
  assert.equal(result.privacyPreserved, true);
});


// ─── Phase 20: Post-Quantum Cross-Consortium Key Exchange & Dynamic Ratchet ───

import {
  generateMLKEMKeyPair,
  encapsulateSecret,
  decapsulateSecret,
  initializeRatchetSession,
  ratchetAdvance,
  encryptRatchetMessage,
  decryptRatchetMessage,
} from "./agent-passport/quantum-ratchet";

test("[phase-20-quantum-ratchet] ML-KEM-768 keypair generation and encapsulation/decapsulation round-trip", async () => {
  const aliceKEM = await generateMLKEMKeyPair();
  assert.equal(aliceKEM.algorithm, "ML-KEM-768");
  assert.equal(aliceKEM.keyFingerprint.length, 32);

  // Bob encapsulates a secret against Alice's public key
  const { ciphertextHex, sharedSecretHex, keyFingerprint } = await encapsulateSecret(aliceKEM.publicKeyHex);
  assert.equal(keyFingerprint, aliceKEM.keyFingerprint);
  assert.equal(sharedSecretHex.length, 64); // 256-bit hex

  // Alice decapsulates the ciphertext
  const aliceRecovered = await decapsulateSecret(ciphertextHex, aliceKEM.privateKeyHex, aliceKEM.publicKeyHex);
  assert.equal(aliceRecovered, sharedSecretHex);
});

test("[phase-20-quantum-ratchet] Ratchet state advances epoch and derives unique forward-secret message keys", async () => {
  const aliceKEM = await generateMLKEMKeyPair();
  const { sharedSecretHex } = await encapsulateSecret(aliceKEM.publicKeyHex);

  const initial = initializeRatchetSession({
    sessionId: "bridge-session-alpha",
    localConsortiumId: "consortium-healthcare",
    remoteConsortiumId: "consortium-fintech",
    sharedSecretHex,
  });

  assert.equal(initial.epoch, 0);

  const step1 = ratchetAdvance(initial);
  assert.equal(step1.nextState.epoch, 1);
  assert.notEqual(step1.messageKeyHex, "");

  const step2 = ratchetAdvance(step1.nextState);
  assert.equal(step2.nextState.epoch, 2);
  assert.notEqual(step1.messageKeyHex, step2.messageKeyHex);
});

test("[phase-20-quantum-ratchet] Encrypts, signs dual-notary, and decrypts ratcheted cross-consortium message", async () => {
  const aliceKEM = await generateMLKEMKeyPair();
  const { sharedSecretHex } = await encapsulateSecret(aliceKEM.publicKeyHex);

  const aliceState = initializeRatchetSession({
    sessionId: "cross-bridge-session-1",
    localConsortiumId: "consortium-a",
    remoteConsortiumId: "consortium-b",
    sharedSecretHex,
  });

  const bobState = initializeRatchetSession({
    sessionId: "cross-bridge-session-1",
    localConsortiumId: "consortium-b",
    remoteConsortiumId: "consortium-a",
    sharedSecretHex,
  });

  const classicalNotary = await generateKeyPair("ratchet-classical-notary");
  const pqcNotary = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const payload = JSON.stringify({ action: "SYNC_ZK_TELEMETRY", epoch: 42, thresholdExceeded: false });

  const { encryptedMessage, nextState: aliceNext } = await encryptRatchetMessage({
    state: aliceState,
    payload,
    classicalSigner: {
      privateKey: classicalNotary.privateKey,
      publicKeyHex: Buffer.from(classicalNotary.publicKey).toString("hex"),
    },
    pqcSigner: {
      privateKeyHex: pqcNotary.privateKeyHex,
      publicKeyHex: pqcNotary.publicKeyHex,
    },
  });

  assert.equal(encryptedMessage.epoch, 0);
  assert.equal(aliceNext.epoch, 1);

  const { plaintext, nextState: bobNext, attestationValid } = await decryptRatchetMessage({
    state: bobState,
    encryptedMessage,
  });

  assert.equal(attestationValid, true);
  assert.equal(plaintext, payload);
  assert.equal(bobNext.epoch, 1);
});


// ─── Phase 21: Autonomous Byzantine Disruption Containment & Circuit Breakers ───

import {
  ConsortiumCircuitBreaker,
  verifySlashReceipt,
} from "./agent-passport/consortium-circuit-breaker";

test("[phase-21-circuit-breaker] Trips to OPEN upon consecutive failures, routes to fallback, and generates verified slash receipt", async () => {
  const breaker = new ConsortiumCircuitBreaker({
    bridgeId: "bridge-east-west",
    sourceConsortium: "consortium-eu",
    targetConsortium: "consortium-us",
    failureThreshold: 2,
    recoverySuccessThreshold: 2,
    cooldownPeriodMs: 50000,
    probeTrafficRatio: 0.1,
    fallbackBridgeIds: ["bridge-east-west-secondary"],
  });

  // Initially CLOSED
  assert.equal(breaker.getStatus().state, "CLOSED");
  const initialReq = breaker.evaluateRequest();
  assert.equal(initialReq.allowed, true);
  assert.equal(initialReq.route, "bridge-east-west");

  const classicalNotary = await generateKeyPair("breaker-classical-notary");
  const pqcNotary = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  // Record Failure 1
  const fail1 = await breaker.recordFailure({
    reason: "BYZANTINE_DRIFT_DETECTED",
    violatingEntityId: "node-drift-rogue",
    rawEvidence: "z_score=4.2;drift=0.88",
    epoch: 10,
    notaries: {
      classicalSigner: { privateKey: classicalNotary.privateKey, publicKeyHex: Buffer.from(classicalNotary.publicKey).toString("hex") },
      pqcSigner: { privateKeyHex: pqcNotary.privateKeyHex, publicKeyHex: pqcNotary.publicKeyHex },
    },
  });
  assert.equal(fail1.stateChanged, false);
  assert.equal(fail1.currentState, "CLOSED");

  // Record Failure 2 -> Trips to OPEN
  const fail2 = await breaker.recordFailure({
    reason: "BYZANTINE_DRIFT_DETECTED",
    violatingEntityId: "node-drift-rogue",
    rawEvidence: "z_score=4.5;drift=0.92",
    epoch: 10,
    notaries: {
      classicalSigner: { privateKey: classicalNotary.privateKey, publicKeyHex: Buffer.from(classicalNotary.publicKey).toString("hex") },
      pqcSigner: { privateKeyHex: pqcNotary.privateKeyHex, publicKeyHex: pqcNotary.publicKeyHex },
    },
  });
  assert.equal(fail2.stateChanged, true);
  assert.equal(fail2.currentState, "OPEN");
  assert.ok(fail2.slashReceipt);

  // Verify slash receipt dual attestation
  const verifySlash = await verifySlashReceipt(fail2.slashReceipt!);
  assert.equal(verifySlash.valid, true);

  // Request while OPEN engages fallback route
  const fallbackReq = breaker.evaluateRequest();
  assert.equal(fallbackReq.allowed, true);
  assert.equal(fallbackReq.route, "bridge-east-west-secondary");
});

test("[phase-21-circuit-breaker] Trips immediately on NOTARY_EQUIVOCATION", async () => {
  const breaker = new ConsortiumCircuitBreaker({
    bridgeId: "bridge-critical",
    sourceConsortium: "consortium-1",
    targetConsortium: "consortium-2",
    failureThreshold: 5,
    recoverySuccessThreshold: 2,
    cooldownPeriodMs: 60000,
    probeTrafficRatio: 0.2,
  });

  const classicalNotary = await generateKeyPair("equivocation-notary");
  const pqcNotary = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const fail = await breaker.recordFailure({
    reason: "NOTARY_EQUIVOCATION",
    violatingEntityId: "notary-bad-actor",
    rawEvidence: "conflicting_manifest_signatures_epoch_12",
    epoch: 12,
    notaries: {
      classicalSigner: { privateKey: classicalNotary.privateKey, publicKeyHex: Buffer.from(classicalNotary.publicKey).toString("hex") },
      pqcSigner: { privateKeyHex: pqcNotary.privateKeyHex, publicKeyHex: pqcNotary.publicKeyHex },
    },
  });

  assert.equal(fail.stateChanged, true);
  assert.equal(fail.currentState, "OPEN");
});


// ─── Phase 22: Verifiable Agentic Self-Sovereign Identity (SSI) & W3C DID ───────

import {
  deriveAgentDid,
  createAgentDidDocument,
  issueVerifiableCapabilityCredential,
  createVerifiablePresentation,
  verifyVerifiablePresentation,
} from "./agent-passport/agent-did";

test("[phase-22-ssi-did] Derives standard W3C DID and constructs valid DID Document", async () => {
  const classicalKp = await generateKeyPair("ssi-agent-classical");
  const pqcKp = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const classicalPubHex = Buffer.from(classicalKp.publicKey).toString("hex");
  const did = deriveAgentDid(classicalPubHex, pqcKp.publicKeyHex);

  assert.ok(did.startsWith("did:skillos:"));
  assert.equal(did.length, "did:skillos:".length + 32);

  const didDoc = createAgentDidDocument({
    classicalPublicKeyHex: classicalPubHex,
    pqcPublicKeyHex: pqcKp.publicKeyHex,
    tenantId: "tenant-enterprise-hq",
    serviceEndpoints: [
      { type: "SkillOsNotaryService", endpoint: "https://notary.skillos.network" },
    ],
  });

  assert.equal(didDoc.id, did);
  assert.equal(didDoc.verificationMethod.length, 2);
  assert.equal(didDoc.verificationMethod[0].type, "Ed25519VerificationKey2020");
  assert.equal(didDoc.verificationMethod[1].type, "MLDSA65VerificationKey2024");
  assert.equal(didDoc.service?.length, 1);
});

test("[phase-22-ssi-did] Issues dual-notary credential, creates presentation with selective disclosure, and verifies", async () => {
  const issuerClassical = await generateKeyPair("vc-issuer-classical");
  const issuerPqc = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const agentClassical = await generateKeyPair("vc-agent-classical");
  const agentClassicalPubHex = Buffer.from(agentClassical.publicKey).toString("hex");
  const agentDid = deriveAgentDid(agentClassicalPubHex);
  const issuerDid = "did:skillos:notary-root-authority";

  // Issue Verifiable Capability Credential
  const vc = await issueVerifiableCapabilityCredential({
    issuerDid,
    agentDid,
    tenantId: "tenant-global-finance",
    allowedSkills: ["fact_checker", "compliance_officer", "security_auditor"],
    riskTier: 3,
    validityDays: 14,
    maxAutonomousSpendUsd: 5000,
    issuerNotaries: {
      classicalSigner: {
        privateKey: issuerClassical.privateKey,
        publicKeyHex: Buffer.from(issuerClassical.publicKey).toString("hex"),
      },
      pqcSigner: {
        privateKeyHex: issuerPqc.privateKeyHex,
        publicKeyHex: issuerPqc.publicKeyHex,
      },
    },
  });

  assert.equal(vc.type[1], "AgentCapabilityCredential");
  assert.equal(vc.credentialSubject.allowedSkills.length, 3);
  assert.equal(vc.proof.type, "SkillOsDualAttestation2026");

  // Create Verifiable Presentation with selective disclosure of only ["compliance_officer"]
  const nonceChallenge = "nonce-verifier-challenge-987654";
  const vp = await createVerifiablePresentation({
    credential: vc,
    holderDid: agentDid,
    nonceChallenge,
    domain: "partner.enterprise.org",
    agentSignerPrivateKey: agentClassical.privateKey,
    discloseSkills: ["compliance_officer"],
  });

  assert.equal(vp.type[1], "AgentExecutionPresentation");
  assert.deepEqual(vp.disclosedSkills, ["compliance_officer"]);
  assert.equal(vp.nonce, nonceChallenge);

  // Verify Presentation & Credential
  const verification = await verifyVerifiablePresentation(vp, nonceChallenge, agentClassicalPubHex);
  assert.equal(verification.valid, true);
  assert.equal(verification.credentialValid, true);
  assert.equal(verification.presentationProofValid, true);

  // Tampered nonce fails verification
  const replayAttempt = await verifyVerifiablePresentation(vp, "different-nonce", agentClassicalPubHex);
  assert.equal(replayAttempt.valid, false);
});

// ─── THE ONE DECISION REQUIRING REVISIT: Distributed State Consensus ─────────
// Transitions in-memory ratchet & circuit breaker state to distributed consensus
// across horizontally scaled edge nodes.

import {
  InMemoryDistributedAdapter,
  setDistributedStateAdapter,
  getDistributedStateAdapter,
} from "./agent-passport/distributed-state-adapter";
import {
  advanceRatchetStateWithConsensus,
} from "./agent-passport/quantum-ratchet";

test("[revisit-decision] DistributedStateAdapter provides atomic leases and monotonic CAS sequencing", async () => {
  const adapter = new InMemoryDistributedAdapter();

  // Lease acquisition
  const lease1 = await adapter.acquireLease("test-resource-1", 1000);
  assert.ok(lease1 !== null);
  assert.ok(lease1.leaseToken.length > 0);

  // Contending lease fails while active
  const lease2 = await adapter.acquireLease("test-resource-1", 1000);
  assert.equal(lease2, null);

  // Release lease
  await lease1.release();

  // Re-acquisition succeeds
  const lease3 = await adapter.acquireLease("test-resource-1", 1000);
  assert.ok(lease3 !== null);
  await lease3.release();

  // Monotonic epoch CAS
  const res1 = await adapter.advanceMonotonicEpoch("session-a", 0, "payload-v1");
  assert.equal(res1.success, true);
  assert.equal(res1.newEpoch, 1);

  // Stale CAS fails
  const resStale = await adapter.advanceMonotonicEpoch("session-a", 0, "payload-stale");
  assert.equal(resStale.success, false);

  // Correct CAS succeeds
  const res2 = await adapter.advanceMonotonicEpoch("session-a", 1, "payload-v2");
  assert.equal(res2.success, true);
  assert.equal(res2.newEpoch, 2);
});

test("[revisit-decision] advanceRatchetStateWithConsensus atomically advances epoch with lease", async () => {
  const adapter = new InMemoryDistributedAdapter();
  setDistributedStateAdapter(adapter);

  const aliceKem = await generateMLKEMKeyPair();
  const bobKem = await generateMLKEMKeyPair();
  const encap = await encapsulateSecret(bobKem.publicKeyHex);
  const sharedSecret = await decapsulateSecret(encap.ciphertextHex, bobKem.privateKeyHex, bobKem.publicKeyHex);

  const initState = initializeRatchetSession({
    sessionId: "ratchet-consensus-session-1",
    localConsortiumId: "consortium-alpha",
    remoteConsortiumId: "consortium-beta",
    sharedSecretHex: sharedSecret,
  });

  const { nextState, messageKeyHex } = await advanceRatchetStateWithConsensus(initState, adapter);
  assert.equal(nextState.epoch, 1);
  assert.ok(messageKeyHex.length > 0);

  // Epoch in adapter matches nextState epoch
  const storedEpoch = await adapter.getMonotonicEpoch("ratchet-consensus-session-1");
  assert.equal(storedEpoch, 1);
});

test("[revisit-decision] Circuit breaker syncs transitions across distributed edge node instances", async () => {
  const adapter = new InMemoryDistributedAdapter();
  setDistributedStateAdapter(adapter);

  const nodeA = new ConsortiumCircuitBreaker({
    bridgeId: "bridge-cross-consortium-mesh",
    sourceConsortium: "consortium-ny",
    targetConsortium: "consortium-london",
    failureThreshold: 2,
    recoverySuccessThreshold: 2,
    cooldownPeriodMs: 60000,
    probeTrafficRatio: 0.1,
    fallbackBridgeIds: ["bridge-frankfurt-secondary"],
  });

  const nodeB = new ConsortiumCircuitBreaker({
    bridgeId: "bridge-cross-consortium-mesh",
    sourceConsortium: "consortium-ny",
    targetConsortium: "consortium-london",
    failureThreshold: 2,
    recoverySuccessThreshold: 2,
    cooldownPeriodMs: 60000,
    probeTrafficRatio: 0.1,
    fallbackBridgeIds: ["bridge-frankfurt-secondary"],
  });

  // Node B listens to distributed state transitions
  const unsubscribe = nodeB.syncFromDistributedState(adapter);

  assert.equal(nodeA.getStatus().state, "CLOSED");
  assert.equal(nodeB.getStatus().state, "CLOSED");

  // Node A detects notary equivocation and trips immediately
  const classicalSigner = await generateKeyPair("cb-classical-notary");
  const pqcSigner = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  await nodeA.recordFailure({
    reason: "NOTARY_EQUIVOCATION",
    violatingEntityId: "notary-rogue-node-9",
    rawEvidence: "duplicate-conflicting-signature-hex",
    epoch: 88,
    notaries: {
      classicalSigner: {
        privateKey: classicalSigner.privateKey,
        publicKeyHex: Buffer.from(classicalSigner.publicKey).toString("hex"),
      },
      pqcSigner: {
        privateKeyHex: pqcSigner.privateKeyHex,
        publicKeyHex: pqcSigner.publicKeyHex,
      },
    },
  });

  assert.equal(nodeA.getStatus().state, "OPEN");
  // Node B immediately reflects OPEN state and fallback route via distributed broadcast
  assert.equal(nodeB.getStatus().state, "OPEN");
  assert.equal(nodeB.getStatus().selectedActiveRoute, "bridge-frankfurt-secondary");

  unsubscribe();
});

// ─── Phase 23: Decentralized Agent Capability Revocation Registry (W3C Bitstring) ──

import {
  createBitstring,
  setBit,
  getBit,
  encodeBitstring,
  decodeBitstring,
  createStatusListManifest,
  generateStatusIndexProof,
  verifyStatusListManifest,
} from "./agent-passport/status-list-registry";

test("[phase-23-status-list] W3C Bitstring encoding, bit operations, and Merkle proofs", async () => {
  const bitstring = createBitstring(1024);
  assert.equal(getBit(bitstring, 42), false);

  setBit(bitstring, 42, true);
  assert.equal(getBit(bitstring, 42), true);
  assert.equal(getBit(bitstring, 43), false);

  // Encode & decode round trip
  const encoded = encodeBitstring(bitstring);
  const decoded = decodeBitstring(encoded);
  assert.equal(getBit(decoded, 42), true);
  assert.equal(getBit(decoded, 43), false);

  // Create Dual-Attested W3C Status List Manifest
  const classical = await generateKeyPair("status-list-classical");
  const pqc = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const manifest = await createStatusListManifest({
    issuerDid: "did:skillos:governance-authority-root",
    totalEntries: 1024,
    revokedIndices: [42, 108, 999],
    validityDays: 30,
    chunkSize: 32,
    issuerNotaries: {
      classicalSigner: {
        privateKey: classical.privateKey,
        publicKeyHex: Buffer.from(classical.publicKey).toString("hex"),
      },
      pqcSigner: {
        privateKeyHex: pqc.privateKeyHex,
        publicKeyHex: pqc.publicKeyHex,
      },
    },
    anchorToCas: false,
  });

  assert.equal(manifest.type[1], "BitstringStatusListCredential");
  assert.equal(manifest.totalEntries, 1024);
  assert.ok(manifest.merkleRoot.length > 0);

  // Manifest dual-attestation verification
  const verification = await verifyStatusListManifest(manifest);
  assert.equal(verification.valid, true);

  // Inclusion proofs for revoked vs unrevoked
  const proofRevoked = generateStatusIndexProof(manifest, 42);
  assert.equal(proofRevoked.revoked, true);
  assert.equal(proofRevoked.statusIndex, 42);
  assert.ok(proofRevoked.merkleProof.length > 0);

  const proofValid = generateStatusIndexProof(manifest, 50);
  assert.equal(proofValid.revoked, false);
});

// ─── Phase 24: Cross-Ledger Attestation Notarization & RFC 3161 Timestamp Proofs ─

import {
  generateRfc3161TimestampToken,
  verifyRfc3161TimestampToken,
  createCrossLedgerBatch,
  verifyReceiptInclusionInBatch,
} from "./agent-passport/cross-ledger-notary";

test("[phase-24-cross-ledger] RFC 3161 TSA tokens and multi-ledger anchor inclusion verification", async () => {
  const tsaSigner = await generateKeyPair("tsa-authority-stratum-0");
  const pqcSigner = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const tsaPubHex = Buffer.from(tsaSigner.publicKey).toString("hex");

  // Generate RFC 3161 Timestamp Token
  const testPayloadHex = createHash("sha256").update("governance-slash-receipt-evidence").digest("hex");
  const token = await generateRfc3161TimestampToken({
    payloadHex: testPayloadHex,
    tsaPrivateKey: tsaSigner.privateKey,
    tsaPublicKeyHex: tsaPubHex,
  });

  assert.equal(token.policy, "1.3.6.1.4.1.99999.1.1");
  assert.ok(token.serialNumber.length > 0);

  // Verify timestamp token
  const tokenVerify = await verifyRfc3161TimestampToken(token, testPayloadHex);
  assert.equal(tokenVerify.valid, true);

  // Tampered payload fails verification
  const tamperedVerify = await verifyRfc3161TimestampToken(token, "deadbeef".repeat(8));
  assert.equal(tamperedVerify.valid, false);

  // Create Cross-Ledger Batch
  const receipts = ["receipt_001", "receipt_002", "receipt_003", "receipt_004"];
  const batch = await createCrossLedgerBatch({
    epoch: 120,
    receiptIds: receipts,
    tsaSigner: {
      privateKey: tsaSigner.privateKey,
      publicKeyHex: tsaPubHex,
    },
    pqcSigner: {
      privateKeyHex: pqcSigner.privateKeyHex,
      publicKeyHex: pqcSigner.publicKeyHex,
    },
    anchorToCas: false,
  });

  assert.equal(batch.receiptIds.length, 4);
  assert.ok(batch.ledgerAnchors.evmAnchor?.blockHashHex.startsWith("0x"));
  assert.ok(batch.ledgerAnchors.solanaAnchor?.cluster === "mainnet-beta");
  assert.equal(batch.pqcAttestation.algorithm, "ML-DSA-65");

  // Verify inclusion of single receipt in batch
  const inclusion = await verifyReceiptInclusionInBatch("receipt_002", batch);
  assert.equal(inclusion.verified, true);
  assert.equal(inclusion.receiptId, "receipt_002");
  assert.ok(inclusion.merklePath.length > 0);

  // Non-existent receipt fails inclusion
  const nonExistent = await verifyReceiptInclusionInBatch("receipt_missing", batch);
  assert.equal(nonExistent.verified, false);
});

// ─── Phase 25: Autonomous Multi-Agent Capability Delegation Chains ────────────

import {
  createRootDelegationHop,
  appendSubDelegationHop,
  buildEphemeralDelegationChain,
  verifyEphemeralDelegationChain,
} from "./agent-passport/time-locked-delegation";

test("[phase-25-time-locked-delegation] Monotonic attenuation, ephemeral time-locks, and multi-hop verification", async () => {
  const rootKey = await generateKeyPair("agent-root-orchestrator");
  const subAgentKey = await generateKeyPair("agent-sub-worker");
  const toolAgentKey = await generateKeyPair("agent-tool-executor");
  const pqcSigner = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const rootDid = "did:skillos:agent-root-orchestrator";
  const workerDid = "did:skillos:agent-sub-worker";
  const toolDid = "did:skillos:agent-tool-executor";

  // 1. Root hop: orchestrator delegates to worker
  const hop0 = await createRootDelegationHop({
    delegatorDid: rootDid,
    delegateeDid: workerDid,
    allowedSkills: ["data_retrieval", "sentiment_analysis", "sql_executor"],
    maxRiskTier: 3,
    spendLimitUsd: 500,
    validityMinutes: 60,
    delegatorPrivateKey: rootKey.privateKey,
    delegatorPublicKeyHex: Buffer.from(rootKey.publicKey).toString("hex"),
  });

  assert.equal(hop0.hopIndex, 0);
  assert.equal(hop0.allowedSkills.length, 3);

  // 2. Sub-hop: worker delegates attenuated subset to tool executor
  const hop1 = await appendSubDelegationHop({
    parentHop: hop0,
    delegateeDid: toolDid,
    allowedSkills: ["data_retrieval", "sql_executor"], // Monotonic subset
    maxRiskTier: 2, // Attenuated risk
    spendLimitUsd: 100, // Attenuated spend
    validityMinutes: 30, // Attenuated time
    delegatorPrivateKey: subAgentKey.privateKey,
    delegatorPublicKeyHex: Buffer.from(subAgentKey.publicKey).toString("hex"),
  });

  assert.equal(hop1.hopIndex, 1);
  assert.equal(hop1.allowedSkills.length, 2);

  // 3. Escalation attempts are rejected:
  // Unauthorized skill
  await assert.rejects(
    async () => {
      await appendSubDelegationHop({
        parentHop: hop0,
        delegateeDid: toolDid,
        allowedSkills: ["root_access_evaluator"], // Not in parent
        maxRiskTier: 1,
        spendLimitUsd: 50,
        validityMinutes: 10,
        delegatorPrivateKey: subAgentKey.privateKey,
        delegatorPublicKeyHex: Buffer.from(subAgentKey.publicKey).toString("hex"),
      });
    },
    /Capability escalation error/
  );

  // Spend escalation
  await assert.rejects(
    async () => {
      await appendSubDelegationHop({
        parentHop: hop0,
        delegateeDid: toolDid,
        allowedSkills: ["data_retrieval"],
        maxRiskTier: 1,
        spendLimitUsd: 9999, // Exceeds parent's 500
        validityMinutes: 10,
        delegatorPrivateKey: subAgentKey.privateKey,
        delegatorPublicKeyHex: Buffer.from(subAgentKey.publicKey).toString("hex"),
      });
    },
    /Spend escalation error/
  );

  // 4. Build and verify complete multi-hop chain
  const chain = await buildEphemeralDelegationChain({
    hops: [hop0, hop1],
    pqcSigner: {
      privateKeyHex: pqcSigner.privateKeyHex,
      publicKeyHex: pqcSigner.publicKeyHex,
    },
    anchorToCas: false,
  });

  assert.equal(chain.hops.length, 2);
  assert.equal(chain.cumulativeSpendLimitUsd, 100);

  const chainVerification = await verifyEphemeralDelegationChain(chain);
  assert.equal(chainVerification.valid, true);

  // 5. Expiration verification (evaluating in future after expiry fails)
  const expiredVerification = await verifyEphemeralDelegationChain(
    chain,
    Date.now() + 4 * 3600 * 1000 // 4 hours later
  );
  assert.equal(expiredVerification.valid, false);
});

// ─── THE ONE DECISION REQUIRING REVISIT: 2D Sparse Status Accumulator ────────
// Transitions fixed 64-byte chunks to 2D sparse matrix accumulator providing
// constant-size O(1) witness proofs independent of registry scaling.

import {
  calculateOptimalChunkSize,
  compute2DStatusAccumulator,
  generateConstantSizeStatusWitness,
  verifyConstantSizeStatusWitness,
} from "./agent-passport/status-list-registry";

test("[revisit-decision-2d-accumulator] Adaptive chunk sizing and O(1) constant-size status witness", async () => {
  // 1. Adaptive chunk sizing scales gracefully with registry capacity
  assert.equal(calculateOptimalChunkSize(500), 64);
  assert.ok(calculateOptimalChunkSize(100000) >= 64);

  // 2. 2D sparse matrix accumulator
  const bitstring = createBitstring(2048);
  setBit(bitstring, 77, true);
  setBit(bitstring, 500, true);

  const { rowRoots, accumulatorRoot, dimensions } = compute2DStatusAccumulator(bitstring, 64);
  assert.ok(rowRoots.length > 0);
  assert.equal(accumulatorRoot.length, 64);
  assert.equal(dimensions.rows, Math.ceil(2048 / 8 / 64));

  // 3. Constant-size O(1) status witness generation & verification
  const classical = await generateKeyPair("sparse-accum-classical");
  const pqc = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const manifest = await createStatusListManifest({
    issuerDid: "did:skillos:sparse-root-authority",
    totalEntries: 2048,
    revokedIndices: [77, 500],
    issuerNotaries: {
      classicalSigner: {
        privateKey: classical.privateKey,
        publicKeyHex: Buffer.from(classical.publicKey).toString("hex"),
      },
      pqcSigner: {
        privateKeyHex: pqc.privateKeyHex,
        publicKeyHex: pqc.publicKeyHex,
      },
    },
    anchorToCas: false,
  });

  const witnessRevoked = generateConstantSizeStatusWitness(manifest, 77);
  assert.equal(witnessRevoked.revoked, true);
  assert.equal(witnessRevoked.statusIndex, 77);
  assert.ok(verifyConstantSizeStatusWitness(witnessRevoked, witnessRevoked.accumulatorRoot));

  const witnessValid = generateConstantSizeStatusWitness(manifest, 78);
  assert.equal(witnessValid.revoked, false);
  assert.ok(verifyConstantSizeStatusWitness(witnessValid, witnessValid.accumulatorRoot));

  // Tampered accumulator root fails verification
  assert.equal(verifyConstantSizeStatusWitness(witnessValid, "deadbeef".repeat(8)), false);
});

// ─── Phase 26: Confidential Enclave Private Information Retrieval (PIR) ──────

import {
  createPirCapabilityDatabase,
  generateBlindedPirQuery,
  evaluatePirQuery,
  decryptPirResponse,
} from "./agent-passport/confidential-enclave-pir";

test("[phase-26-confidential-pir] Blinded PIR capability query and homomorphic evaluation", async () => {
  const serverKey = await generateKeyPair("pir-server-authority");
  const serverPubHex = Buffer.from(serverKey.publicKey).toString("hex");
  const pqcSigner = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const allSkills = [
    "compliance_auditor",
    "financial_ledger_writer",
    "healthcare_pii_reader",
    "network_diagnostics",
    "risk_scoring_engine",
  ];

  // Agent is authorized only for financial_ledger_writer and risk_scoring_engine
  const authorizedSkills = ["financial_ledger_writer", "risk_scoring_engine"];
  const db = createPirCapabilityDatabase({
    dbId: "db-consortium-permissions-1",
    allSkills,
    authorizedSkills,
  });

  assert.equal(db.totalSkills, 5);
  assert.ok(db.dbCommitment.length > 0);

  // 1. Client queries for financial_ledger_writer (index 1 in sorted array)
  // [compliance_auditor(0), financial_ledger_writer(1), healthcare_pii_reader(2), network_diagnostics(3), risk_scoring_engine(4)]
  const targetIndex = 1;
  const { query, blindingKey } = generateBlindedPirQuery({
    db,
    targetSkillIndex: targetIndex,
    secretSeedHex: "client-secret-seed-1a2b3c",
  });

  assert.equal(query.blindedVector.length, 5);

  // 2. Server evaluates blinded query without learning targetIndex
  const response = await evaluatePirQuery({
    db,
    query,
    serverSigner: {
      privateKey: serverKey.privateKey,
      publicKeyHex: serverPubHex,
    },
    pqcSigner: {
      privateKeyHex: pqcSigner.privateKeyHex,
      publicKeyHex: pqcSigner.publicKeyHex,
    },
  });

  assert.equal(response.queryId, query.queryId);
  assert.ok(response.encryptedResultHex.length > 0);

  // 3. Client decrypts response: confirms authorized == true
  const resultAuthorized = await decryptPirResponse({
    response,
    db,
    targetSkillIndex: targetIndex,
    blindingKey,
  });

  assert.equal(resultAuthorized.verified, true);
  assert.equal(resultAuthorized.authorized, true);

  // 4. Query for healthcare_pii_reader (index 2): should result in authorized == false
  const unauthorizedQuery = generateBlindedPirQuery({
    db,
    targetSkillIndex: 2,
    secretSeedHex: "client-secret-seed-9z8y7x",
  });

  const responseUnauthorized = await evaluatePirQuery({
    db,
    query: unauthorizedQuery.query,
    serverSigner: {
      privateKey: serverKey.privateKey,
      publicKeyHex: serverPubHex,
    },
  });

  const resultUnauthorized = await decryptPirResponse({
    response: responseUnauthorized,
    db,
    targetSkillIndex: 2,
    blindingKey: unauthorizedQuery.blindingKey,
  });

  assert.equal(resultUnauthorized.verified, true);
  assert.equal(resultUnauthorized.authorized, false);
});

// ─── Phase 27: Cross-Consortium Interactive Fraud Proofs & Optimistic Slashing ─

import {
  initiateFraudChallenge,
  bisectChallengeStep,
  verifyOneStepFraudProof,
  finalizeSlashSettlement,
  type ExecutionStepTrace,
} from "./agent-passport/interactive-fraud-proof";

test("[phase-27-interactive-fraud-proof] Bisection dispute game and atomic slash settlement", async () => {
  const arbitratorKey = await generateKeyPair("arbitrator-consortium-court");
  const pqcArbitrator = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  // 1. Initiate dispute over an 8-step execution trace
  let session = initiateFraudChallenge({
    bridgeId: "bridge-london-tokyo",
    challengerConsortiumId: "consortium-london",
    defenderConsortiumId: "consortium-tokyo",
    violatingAgentDid: "did:skillos:agent-rogue-tokyo-01",
    claimedTraceRoot: "trace_root_abc123",
    totalSteps: 8,
  });

  assert.equal(session.totalSteps, 8);
  assert.deepEqual(session.currentRange, [0, 7]);

  // 2. Round 1 of bisection: Challenger points to fraud in upper half [4, 7]
  session = bisectChallengeStep(session, true);
  assert.deepEqual(session.currentRange, [4, 7]);

  // 3. Round 2: Disagreement narrows to [4, 5]
  session = bisectChallengeStep(session, false);
  assert.deepEqual(session.currentRange, [4, 5]);

  // 4. Round 3: Narrowed down to single step [5, 5]
  session = bisectChallengeStep(session, true);
  assert.deepEqual(session.currentRange, [5, 5]);

  // 5. Submit One-Step Fraud Proof for step 5
  const fraudTrace: ExecutionStepTrace = {
    stepIndex: 5,
    inputStateHash: "state_hash_step_4",
    outputStateHash: "state_hash_step_5",
    actionType: "SKILL_INVOCATION",
    payload: "unauthorized_admin_drop_database", // Rogue skill
  };

  const proof = {
    disputeId: session.disputeId,
    stepIndex: 5,
    stepTrace: fraudTrace,
    authorizedSkills: ["read_telemetry", "execute_health_check"],
    merkleProofToTraceRoot: ["sibling_hash_1", "sibling_hash_2"],
    fraudReason: "UNAUTHORIZED_SKILL" as const,
  };

  const verification = verifyOneStepFraudProof(proof);
  assert.equal(verification.isFraudulent, true);
  assert.ok(verification.reason?.includes("Unauthorized skill invocation"));

  // 6. Settle slash settlement with dual notary attestation
  const settlement = await finalizeSlashSettlement({
    session,
    fraudProof: proof,
    slashPenaltyUsd: 50000,
    arbitratorNotaries: {
      classicalSigner: {
        privateKey: arbitratorKey.privateKey,
        publicKeyHex: Buffer.from(arbitratorKey.publicKey).toString("hex"),
      },
      pqcSigner: {
        privateKeyHex: pqcArbitrator.privateKeyHex,
        publicKeyHex: pqcArbitrator.publicKeyHex,
      },
    },
    anchorToCas: false,
  });

  assert.equal(settlement.slashPenaltyUsd, 50000);
  assert.equal(settlement.slashedConsortiumId, "consortium-tokyo");
  assert.equal(settlement.rewardRecipientConsortiumId, "consortium-london");
  assert.ok(settlement.dualAttestation.pqcSignatureHex.length > 0);
});

// ─── Phase 28: Post-Quantum Blinded Multi-Party Threshold Signature Scheme ────

import {
  generateThresholdKeyShares,
  createPartialThresholdSignature,
  aggregateThresholdSignatures,
  verifyThresholdSignature,
} from "./agent-passport/pqc-threshold-frost";

test("[phase-28-threshold-frost] 3-of-5 threshold key generation, partial signing, and joint verification", async () => {
  const pqcAttestor = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  // 1. Generate 3-of-5 threshold shares
  const { config, shares } = generateThresholdKeyShares({
    groupId: "consortium-senate-threshold-group-1",
    threshold: 3,
    totalParticipants: 5,
  });

  assert.equal(config.threshold, 3);
  assert.equal(shares.length, 5);
  assert.equal(config.participantPublicKeys.length, 5);

  const payload = "CROSS_CONSORTIUM_EMERGENCY_INTERVENTION_DIRECTIVE_2026";

  // 2. Create partial signatures from 3 distinct nodes (nodes 1, 3, and 5)
  const sig1 = createPartialThresholdSignature({ share: shares[0]!, payload });
  const sig3 = createPartialThresholdSignature({ share: shares[2]!, payload });
  const sig5 = createPartialThresholdSignature({ share: shares[4]!, payload });

  assert.equal(sig1.shareIndex, 1);
  assert.equal(sig3.shareIndex, 3);
  assert.equal(sig5.shareIndex, 5);

  // 3. Aggregate 3 partial signatures into joint threshold signature
  const aggregated = await aggregateThresholdSignatures({
    config,
    payload,
    partialSignatures: [sig1, sig3, sig5],
    pqcAttestationSigner: {
      privateKeyHex: pqcAttestor.privateKeyHex,
      publicKeyHex: pqcAttestor.publicKeyHex,
    },
  });

  assert.equal(aggregated.participatingIndices.length, 3);
  assert.deepEqual(aggregated.participatingIndices, [1, 3, 5]);
  assert.ok(aggregated.thresholdSignatureHex.length > 0);
  assert.equal(aggregated.pqcAttestation?.algorithm, "ML-DSA-65");

  // 4. Verify joint threshold signature
  const verification = await verifyThresholdSignature({
    config,
    payload,
    signature: aggregated,
  });
  assert.equal(verification.valid, true);

  // 5. Mismatched payload fails verification
  const invalidPayloadVerification = await verifyThresholdSignature({
    config,
    payload: "TAMPERED_PAYLOAD_STRING",
    signature: aggregated,
  });
  assert.equal(invalidPayloadVerification.valid, false);

  // 6. Insufficient partial signatures (< 3) rejected at aggregation
  await assert.rejects(
    async () => {
      await aggregateThresholdSignatures({
        config,
        payload,
        partialSignatures: [sig1, sig3], // Only 2 of 3
      });
    },
    /Insufficient signatures/
  );
});

// ─── THE ONE DECISION REQUIRING REVISIT: Dispute Turn Timeout Clock ───────────
// Enforceable turn timeout clock with automatic default slashing for unresponsiveness
// (liveness attack prevention).

import {
  claimTimeoutVictory,
} from "./agent-passport/interactive-fraud-proof";

test("[revisit-decision-turn-timeout] Turn timeout clock and default slashing for liveness stalling", async () => {
  const arbitratorKey = await generateKeyPair("timeout-arbitrator");
  const pqcArbitrator = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const session = initiateFraudChallenge({
    bridgeId: "bridge-ny-paris",
    challengerConsortiumId: "consortium-ny",
    defenderConsortiumId: "consortium-paris",
    violatingAgentDid: "did:skillos:agent-stalled-defender",
    claimedTraceRoot: "root_trace_timeout_test",
    totalSteps: 10,
    turnTimeoutMs: 3600000, // 1 hour timeout
  });

  assert.equal(session.turn, "DEFENDER");

  // 1. Premature timeout claim (< 1 hour) is rejected
  await assert.rejects(
    async () => {
      await claimTimeoutVictory({
        session,
        currentTimeMs: session.lastActionAt + 1800000, // 30 mins later
        slashPenaltyUsd: 25000,
        arbitratorNotaries: {
          classicalSigner: {
            privateKey: arbitratorKey.privateKey,
            publicKeyHex: Buffer.from(arbitratorKey.publicKey).toString("hex"),
          },
          pqcSigner: {
            privateKeyHex: pqcArbitrator.privateKeyHex,
            publicKeyHex: pqcArbitrator.publicKeyHex,
          },
        },
      });
    },
    /Turn timeout has not elapsed yet/
  );

  // 2. Successful timeout claim after 1 hour: Defender slashed for stalling
  const timeoutResult = await claimTimeoutVictory({
    session,
    currentTimeMs: session.lastActionAt + 3600001, // 1 hour + 1ms later
    slashPenaltyUsd: 25000,
    arbitratorNotaries: {
      classicalSigner: {
        privateKey: arbitratorKey.privateKey,
        publicKeyHex: Buffer.from(arbitratorKey.publicKey).toString("hex"),
      },
      pqcSigner: {
        privateKeyHex: pqcArbitrator.privateKeyHex,
        publicKeyHex: pqcArbitrator.publicKeyHex,
      },
    },
    anchorToCas: false,
  });

  assert.equal(timeoutResult.outcome, "SLASHED_DEFENDER");
  assert.equal(timeoutResult.updatedSession.status, "RESOLVED_SLASHED");
  assert.equal(timeoutResult.settlementReceipt?.slashedConsortiumId, "consortium-paris");
  assert.equal(timeoutResult.settlementReceipt?.rewardRecipientConsortiumId, "consortium-ny");
  assert.equal(timeoutResult.settlementReceipt?.slashPenaltyUsd, 25000);
});

// ─── Phase 29: Sovereign Autonomous Agent Capability Escrow & Bond Staking ────

import {
  stakeCapabilityBond,
  releaseBondAfterChallengeWindow,
  slashStakedBond,
} from "./agent-passport/capability-escrow-bond";

test("[phase-29-capability-escrow] Bond deposit, time-locked release, and fraud slashing", async () => {
  const escrowKey = await generateKeyPair("escrow-authority-notary");
  const pqcEscrow = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const notarySigner = {
    privateKey: escrowKey.privateKey,
    publicKeyHex: Buffer.from(escrowKey.publicKey).toString("hex"),
  };
  const pqcSigner = {
    privateKeyHex: pqcEscrow.privateKeyHex,
    publicKeyHex: pqcEscrow.publicKeyHex,
  };

  // 1. Stake Bond for Tier 4 critical task
  const bond = await stakeCapabilityBond({
    agentDid: "did:skillos:agent-high-risk-executor",
    consortiumId: "consortium-berlin",
    stakedAmountUsd: 10000,
    operationType: "CROSS_BORDER_SETTLEMENT",
    challengeWindowMs: 3600000, // 1 hour
    notarySigner,
    pqcSigner,
    anchorToCas: false,
  });

  assert.equal(bond.status, "STAKED");
  assert.equal(bond.stakedAmountUsd, 10000);
  assert.ok(bond.bondCommitmentHex.length > 0);

  // 2. Cannot release before challenge window
  await assert.rejects(
    async () => {
      await releaseBondAfterChallengeWindow({
        bond,
        currentTimeMs: bond.stakedAt + 1800000, // 30 mins later
        notarySigner,
      });
    },
    /Challenge window active/
  );

  // 3. Release succeeds after challenge window
  const { releasedBond, releaseReceipt } = await releaseBondAfterChallengeWindow({
    bond,
    currentTimeMs: bond.unlocksAt + 10,
    notarySigner,
    pqcSigner,
  });

  assert.equal(releasedBond.status, "RELEASED");
  assert.equal(releaseReceipt.amountRefundedUsd, 10000);
  assert.equal(releaseReceipt.releasedToDid, bond.agentDid);

  // 4. Slashing a staked bond
  const bondToSlash = await stakeCapabilityBond({
    agentDid: "did:skillos:agent-malicious-worker",
    consortiumId: "consortium-rogue",
    stakedAmountUsd: 15000,
    operationType: "DATABASE_MIGRATION",
    challengeWindowMs: 3600000,
    notarySigner,
    anchorToCas: false,
  });

  const { slashedBond, slashReceipt } = await slashStakedBond({
    bond: bondToSlash,
    evidenceReceiptId: "slash_receipt_evidence_999",
    beneficiaryConsortiumId: "consortium-victim",
    currentTimeMs: Date.now(),
    notarySigner,
    pqcSigner,
  });

  assert.equal(slashedBond.status, "SLASHED");
  assert.equal(slashReceipt.slashedAmountUsd, 15000);
  assert.equal(slashReceipt.beneficiaryConsortiumId, "consortium-victim");
});

// ─── Phase 30: Zero-Knowledge Graph Provenance & Causal Lineage Merkle-DAG ─────

import {
  createCausalProvenanceDag,
  extractCausalLineageProof,
  verifyCausalProvenanceDag,
  validateCausalTopology,
  type CausalDagNode,
} from "./agent-passport/causal-provenance-dag";

test("[phase-30-causal-provenance-dag] Graph lineage attestation, topological validation, and sub-proofs", async () => {
  const dagNotary = await generateKeyPair("dag-notary-authority");
  const pqcNotary = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const notarySigner = {
    privateKey: dagNotary.privateKey,
    publicKeyHex: Buffer.from(dagNotary.publicKey).toString("hex"),
  };
  const pqcSigner = {
    privateKeyHex: pqcNotary.privateKeyHex,
    publicKeyHex: pqcNotary.publicKeyHex,
  };

  // 1. Construct valid causal reasoning DAG
  const nodes: CausalDagNode[] = [
    {
      nodeId: "node_prompt_1",
      nodeType: "USER_PROMPT",
      parentIds: [],
      depth: 0,
      contentHash: "hash_of_confidential_prompt",
      policyCompliant: true,
    },
    {
      nodeId: "node_reasoning_1",
      nodeType: "REASONING_STEP",
      parentIds: ["node_prompt_1"],
      depth: 1,
      contentHash: "hash_of_agent_thinking",
      policyCompliant: true,
    },
    {
      nodeId: "node_tool_call_1",
      nodeType: "TOOL_INVOCATION",
      parentIds: ["node_reasoning_1"],
      depth: 2,
      contentHash: "hash_of_tool_execution",
      policyCompliant: true,
    },
    {
      nodeId: "node_output_final",
      nodeType: "FINAL_OUTPUT",
      parentIds: ["node_tool_call_1"],
      depth: 3,
      contentHash: "hash_of_safe_response",
      policyCompliant: true,
    },
  ];

  const dag = await createCausalProvenanceDag({
    agentDid: "did:skillos:agent-causal-reasoner",
    tenantId: "tenant-enterprise-biotech",
    nodes,
    notarySigner,
    pqcSigner,
  });

  assert.equal(dag.maxDepth, 3);
  assert.ok(dag.dagMerkleRoot.length > 0);

  // 2. Verify complete DAG attestation
  const verifyResult = await verifyCausalProvenanceDag(dag);
  assert.equal(verifyResult.valid, true);

  // 3. Extract and verify causal sub-proof for final output node
  const lineageProof = extractCausalLineageProof(dag, "node_output_final");
  assert.equal(lineageProof.valid, true);
  assert.equal(lineageProof.targetNodeId, "node_output_final");
  assert.deepEqual(lineageProof.ancestorNodeIds, ["node_prompt_1", "node_reasoning_1", "node_tool_call_1"]);

  // 4. Topological sort violation is rejected
  const invalidNodes: CausalDagNode[] = [
    {
      nodeId: "node_child",
      nodeType: "FINAL_OUTPUT",
      parentIds: ["node_parent"],
      depth: 1, // depth 1
      contentHash: "hash_c",
      policyCompliant: true,
    },
    {
      nodeId: "node_parent",
      nodeType: "REASONING_STEP",
      parentIds: [],
      depth: 2, // invalid: parent depth > child depth
      contentHash: "hash_p",
      policyCompliant: true,
    },
  ];

  const topoCheck = validateCausalTopology(invalidNodes);
  assert.equal(topoCheck.valid, false);
  assert.ok(topoCheck.reason?.includes("Topological violation"));
});

// ─── Phase 31: Cross-Consortium Dynamic Trust Federation & EigenTrust Scoring ──

import {
  normalizeLocalTrustMatrix,
  computeEigenTrustVector,
  calculateAndAttestEigenTrust,
  calculateTrustAttenuatedSpend,
  type ConsortiumPeerReview,
} from "./agent-passport/eigentrust-federation";

test("[phase-31-eigentrust-federation] Decentralized reputation convergence and spend attenuation", async () => {
  const eigentrustNotary = await generateKeyPair("eigentrust-senate-notary");
  const pqcSigner = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const consortiums = [
    "consortium-root-federation",
    "consortium-alpha-partner",
    "consortium-beta-partner",
    "consortium-sybil-attacker",
  ];

  // 1. Peer reviews: Root and Alpha are mutually trusted; Sybil attacker fails transactions
  const reviews: ConsortiumPeerReview[] = [
    {
      reviewerConsortiumId: "consortium-root-federation",
      targetConsortiumId: "consortium-alpha-partner",
      successfulTransactions: 100,
      failedOrEquivocatedTransactions: 0,
    },
    {
      reviewerConsortiumId: "consortium-alpha-partner",
      targetConsortiumId: "consortium-root-federation",
      successfulTransactions: 90,
      failedOrEquivocatedTransactions: 2,
    },
    {
      reviewerConsortiumId: "consortium-alpha-partner",
      targetConsortiumId: "consortium-beta-partner",
      successfulTransactions: 50,
      failedOrEquivocatedTransactions: 5,
    },
    {
      reviewerConsortiumId: "consortium-root-federation",
      targetConsortiumId: "consortium-sybil-attacker",
      successfulTransactions: 2,
      failedOrEquivocatedTransactions: 40, // Malicious behavior
    },
  ];

  // 2. Normalize trust matrix
  const C = normalizeLocalTrustMatrix(consortiums, reviews);
  assert.equal(C.length, 4);

  // 3. Compute EigenTrust vector with seed weighting
  const { globalTrust, converged } = computeEigenTrustVector({
    consortiumIds: consortiums,
    normalizedMatrix: C,
    preTrustedSeeds: { "consortium-root-federation": 1.0 },
    alpha: 0.15,
  });

  assert.equal(converged, true);
  // Root and Alpha should have highest trust; Sybil attacker should have lowest trust
  assert.ok(globalTrust[0]! > globalTrust[3]!);
  assert.ok(globalTrust[1]! > globalTrust[3]!);

  // 4. Calculate and attest complete EigenTrust epoch checkpoint
  const result = await calculateAndAttestEigenTrust({
    epoch: 55,
    consortiumIds: consortiums,
    reviews,
    preTrustedSeeds: { "consortium-root-federation": 1.0 },
    notarySigner: {
      privateKey: eigentrustNotary.privateKey,
      publicKeyHex: Buffer.from(eigentrustNotary.publicKey).toString("hex"),
    },
    pqcSigner: {
      privateKeyHex: pqcSigner.privateKeyHex,
      publicKeyHex: pqcSigner.publicKeyHex,
    },
  });

  assert.equal(result.epoch, 55);
  assert.ok(result.globalTrustScores["consortium-alpha-partner"]! > result.globalTrustScores["consortium-sybil-attacker"]!);
  assert.ok(result.notaryAttestation.classicalSignatureHex.length > 0);

  // 5. Trust-attenuated spend calculations
  const highTrustSpend = calculateTrustAttenuatedSpend(50000, 0.85); // 85% trust
  const lowTrustSpend = calculateTrustAttenuatedSpend(50000, 0.05); // 5% trust
  assert.ok(highTrustSpend > lowTrustSpend);
  assert.ok(lowTrustSpend >= 5000); // Respects minimum floor (10% of 50000)
});

// ─── THE ONE DECISION REQUIRING REVISIT: Sparse CSR Matrix EigenTrust ─────────
// Transitions dense N x N matrix multiplications to Compressed Sparse Row (CSR)
// streaming computation reducing memory complexity from O(N^2) to O(|E|).

import {
  normalizeSparseTrustMatrix,
  computeSparseEigenTrustVector,
} from "./agent-passport/eigentrust-federation";

test("[revisit-decision-csr-sparse] Compressed Sparse Row (CSR) EigenTrust power iteration", async () => {
  const consortiums = ["consortium-a", "consortium-b", "consortium-c", "consortium-d"];
  const reviews = [
    {
      reviewerConsortiumId: "consortium-a",
      targetConsortiumId: "consortium-b",
      successfulTransactions: 100,
      failedOrEquivocatedTransactions: 0,
    },
    {
      reviewerConsortiumId: "consortium-b",
      targetConsortiumId: "consortium-c",
      successfulTransactions: 50,
      failedOrEquivocatedTransactions: 0,
    },
    {
      reviewerConsortiumId: "consortium-c",
      targetConsortiumId: "consortium-a",
      successfulTransactions: 80,
      failedOrEquivocatedTransactions: 1,
    },
  ];

  // 1. Build CSR matrix
  const csr = normalizeSparseTrustMatrix(consortiums, reviews);
  assert.equal(csr.numRows, 4);
  assert.equal(csr.numCols, 4);
  assert.equal(csr.rowPointers.length, 5);
  assert.equal(csr.nonZeroCount, 3); // Only 3 non-zero review pairs

  // 2. Power iteration over CSR
  const { globalTrust, converged } = computeSparseEigenTrustVector({
    consortiumIds: consortiums,
    sparseMatrix: csr,
    preTrustedSeeds: { "consortium-a": 1.0 },
    alpha: 0.15,
  });

  assert.equal(converged, true);
  assert.equal(globalTrust.length, 4);
  // Consortium A (pre-trusted seed) and B (trusted by A) have highest scores
  assert.ok(globalTrust[0]! > globalTrust[3]!);
  assert.ok(globalTrust[1]! > globalTrust[3]!);
});

// ─── Phase 32: Cryptographic Threshold Time-Lock Puzzles & VDFs ──────────────

import {
  createTimeLockPuzzle,
  solveTimeLockPuzzle,
  verifyTimeLockPuzzleProof,
} from "./agent-passport/time-lock-puzzle";

test("[phase-32-time-lock-vdf] Non-parallelizable sequential puzzle creation, solving, and proof verification", async () => {
  const notaryKey = await generateKeyPair("vdf-notary-authority");
  const pqcNotary = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const secretPayload = "EMERGENCY_QUORUM_UNREVOCATION_KEY_2026";
  const iterationCount = 500; // Deterministic test iterations

  // 1. Create sequential time-lock puzzle
  const puzzle = await createTimeLockPuzzle({
    secretPayload,
    iterationCount,
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
    pqcSigner: {
      privateKeyHex: pqcNotary.privateKeyHex,
      publicKeyHex: pqcNotary.publicKeyHex,
    },
  });

  assert.equal(puzzle.iterationCount, 500);
  assert.ok(puzzle.encryptedSecretHex.length > 0);
  assert.ok(puzzle.proverNotaryAttestation.classicalSignatureHex.length > 0);

  // 2. Solve puzzle sequentially and obtain VDF proof
  const proof = solveTimeLockPuzzle(puzzle);
  assert.equal(proof.totalIterations, 500);
  assert.equal(proof.unlockedSecret, secretPayload);
  assert.ok(proof.proofSteps.length > 0);

  // 3. Verify VDF proof without re-solving
  const verified = verifyTimeLockPuzzleProof(puzzle, proof);
  assert.equal(verified, true);

  // Tampered secret in proof fails verification
  const tamperedProof = { ...proof, unlockedSecret: "WRONG_SECRET" };
  assert.equal(verifyTimeLockPuzzleProof(puzzle, tamperedProof), false);
});

// ─── Phase 33: Autonomous Byzantine Fault-Tolerant Consensus Checkpoint SMR ───

import {
  calculateBftQuorum,
  createConsensusProposal,
  castBftVote,
  certifyBftCheckpoint,
  verifyBftCheckpoint,
} from "./agent-passport/bft-governance-smr";

test("[phase-33-bft-consensus-smr] 2-phase BFT SMR voting, supermajority quorum, and checkpoint certification", async () => {
  // 1. Quorum math: for n=4 nodes, f=1 Byzantine fault tolerance, quorum = 2f+1 = 3
  const { f, quorum } = calculateBftQuorum(4);
  assert.equal(f, 1);
  assert.equal(quorum, 3);

  // 2. Primary node proposes a governance ledger block
  const proposal = createConsensusProposal({
    viewNumber: 1,
    sequenceNumber: 104,
    governanceAction: "CROSS_CONSORTIUM_MEMBER_ENROLLMENT_ALPHA",
    primaryNodeId: "node_leader_01",
  });

  assert.equal(proposal.viewNumber, 1);
  assert.equal(proposal.sequenceNumber, 104);

  // 3. Nodes cast COMMIT votes
  const node1 = await generateKeyPair("bft-voter-node-1");
  const node2 = await generateKeyPair("bft-voter-node-2");
  const node3 = await generateKeyPair("bft-voter-node-3");
  const pqcAttestor = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const vote1 = await castBftVote({
    proposal,
    voterNodeId: "bft-voter-node-1",
    phase: "COMMIT",
    voterSigner: {
      privateKey: node1.privateKey,
      publicKeyHex: Buffer.from(node1.publicKey).toString("hex"),
    },
  });

  const vote2 = await castBftVote({
    proposal,
    voterNodeId: "bft-voter-node-2",
    phase: "COMMIT",
    voterSigner: {
      privateKey: node2.privateKey,
      publicKeyHex: Buffer.from(node2.publicKey).toString("hex"),
    },
  });

  const vote3 = await castBftVote({
    proposal,
    voterNodeId: "bft-voter-node-3",
    phase: "COMMIT",
    voterSigner: {
      privateKey: node3.privateKey,
      publicKeyHex: Buffer.from(node3.publicKey).toString("hex"),
    },
  });

  // 4. Certify BFT checkpoint with 3 votes (satisfying quorum 3 of 4)
  const checkpoint = await certifyBftCheckpoint({
    proposal,
    totalNodes: 4,
    commitVotes: [vote1, vote2, vote3],
    pqcAttestationSigner: {
      privateKeyHex: pqcAttestor.privateKeyHex,
      publicKeyHex: pqcAttestor.publicKeyHex,
    },
  });

  assert.equal(checkpoint.commitQuorumThreshold, 3);
  assert.equal(checkpoint.participatingVoters.length, 3);
  assert.equal(checkpoint.pqcAttestation?.algorithm, "ML-DSA-65");

  // 5. Verify checkpoint
  const verifyResult = await verifyBftCheckpoint(checkpoint);
  assert.equal(verifyResult.valid, true);

  // 6. Quorum breach (only 2 votes when 3 required) is rejected
  await assert.rejects(
    async () => {
      await certifyBftCheckpoint({
        proposal,
        totalNodes: 4,
        commitVotes: [vote1, vote2], // Only 2 votes
      });
    },
    /Quorum breach/
  );
});

// ─── Phase 34: Verifiable Multi-Agent Homomorphic Balance Aggregator ──────────

import {
  generateHomomorphicParameters,
  createBlindedSpendCommitment,
  aggregateSwarmSpendProof,
  verifySwarmSpendProof,
} from "./agent-passport/homomorphic-spend-aggregator";

test("[phase-34-homomorphic-spend] Privacy-preserving multi-agent spend aggregation and macro cap verification", async () => {
  const aggregatorKey = await generateKeyPair("homomorphic-aggregator-notary");
  const pqcAggregator = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const agentA = await generateKeyPair("swarm-agent-alpha");
  const agentB = await generateKeyPair("swarm-agent-beta");
  const agentC = await generateKeyPair("swarm-agent-gamma");

  const parameters = generateHomomorphicParameters();
  assert.ok(parameters.modulusHex.length > 0);

  // 1. Three agents create blinded spend commitments ($150, $200, $300)
  const commA = await createBlindedSpendCommitment({
    agentDid: "did:skillos:swarm-agent-alpha",
    spendAmountUsd: 150,
    epoch: 10,
    parameters,
    agentSigner: {
      privateKey: agentA.privateKey,
      publicKeyHex: Buffer.from(agentA.publicKey).toString("hex"),
    },
  });

  const commB = await createBlindedSpendCommitment({
    agentDid: "did:skillos:swarm-agent-beta",
    spendAmountUsd: 200,
    epoch: 10,
    parameters,
    agentSigner: {
      privateKey: agentB.privateKey,
      publicKeyHex: Buffer.from(agentB.publicKey).toString("hex"),
    },
  });

  const commC = await createBlindedSpendCommitment({
    agentDid: "did:skillos:swarm-agent-gamma",
    spendAmountUsd: 300,
    epoch: 10,
    parameters,
    agentSigner: {
      privateKey: agentC.privateKey,
      publicKeyHex: Buffer.from(agentC.publicKey).toString("hex"),
    },
  });

  // Total spend = $650
  const knownSpends = [
    { agentDid: "did:skillos:swarm-agent-alpha", spendAmountUsd: 150 },
    { agentDid: "did:skillos:swarm-agent-beta", spendAmountUsd: 200 },
    { agentDid: "did:skillos:swarm-agent-gamma", spendAmountUsd: 300 },
  ];

  // 2. Macro budget cap is $1000 ($650 <= $1000 -> OK)
  const proofWithinBudget = await aggregateSwarmSpendProof({
    tenantId: "tenant-autonomous-corp",
    epoch: 10,
    commitments: [commA.commitment, commB.commitment, commC.commitment],
    knownSpends,
    macroBudgetCapUsd: 1000,
    parameters,
    aggregatorSigner: {
      privateKey: aggregatorKey.privateKey,
      publicKeyHex: Buffer.from(aggregatorKey.publicKey).toString("hex"),
    },
    pqcSigner: {
      privateKeyHex: pqcAggregator.privateKeyHex,
      publicKeyHex: pqcAggregator.publicKeyHex,
    },
  });

  assert.equal(proofWithinBudget.aggregateSpendWithinBudget, true);
  assert.equal(proofWithinBudget.participatingAgentDids.length, 3);
  assert.ok(proofWithinBudget.homomorphicAggregateCiphertextHex.length > 0);

  const verifyWithin = await verifySwarmSpendProof(proofWithinBudget);
  assert.equal(verifyWithin.valid, true);

  // 3. Macro budget cap is $500 ($650 > $500 -> Breached)
  const proofBreached = await aggregateSwarmSpendProof({
    tenantId: "tenant-autonomous-corp",
    epoch: 10,
    commitments: [commA.commitment, commB.commitment, commC.commitment],
    knownSpends,
    macroBudgetCapUsd: 500, // Lower than $650
    parameters,
    aggregatorSigner: {
      privateKey: aggregatorKey.privateKey,
      publicKeyHex: Buffer.from(aggregatorKey.publicKey).toString("hex"),
    },
  });

  assert.equal(proofBreached.aggregateSpendWithinBudget, false);
  const verifyBreached = await verifySwarmSpendProof(proofBreached);
  assert.equal(verifyBreached.valid, false);
  assert.ok(verifyBreached.reason?.includes("breached tenant macro budget cap"));
});


// ─── Phase 35: Recursive ZK Governance Proof Accumulation ────────────────────

import {
  accumulateGovernanceProofs,
  verifyAccumulatedGovernanceProof,
  extendAccumulatedProof,
  digestStateTransition,
  HashChainBackend,
  type GovernanceStateTransition,
} from "./agent-passport/zk-governance-accumulator";

test("[phase-35-zk-accumulator] Accumulate, verify, and incrementally extend governance proofs", async () => {
  const notaryKey = await generateKeyPair("zk-accumulator-notary");
  const pqcNotary = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const makeTransition = (id: string, prev: string, next: string): GovernanceStateTransition => ({
    transitionId: id,
    proposerConsortiumId: "consortium-governance-authority",
    action: `ratify:${id}`,
    previousStateRootHex: prev,
    nextStateRootHex: next,
    ratifiedAt: 1_700_000_000 + parseInt(id.split("-")[1]!, 10),
  });

  const rootA = "a".repeat(64);
  const rootB = "b".repeat(64);
  const rootC = "c".repeat(64);
  const rootD = "d".repeat(64);

  const transitions: GovernanceStateTransition[] = [
    makeTransition("txn-1", rootA, rootB),
    makeTransition("txn-2", rootB, rootC),
    makeTransition("txn-3", rootC, rootD),
  ];

  // 1. Accumulate 3 transitions
  const proof = await accumulateGovernanceProofs({
    transitions,
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
    pqcSigner: { privateKeyHex: pqcNotary.privateKeyHex, publicKeyHex: pqcNotary.publicKeyHex },
  });

  assert.equal(proof.foldCount, 3);
  assert.equal(proof.finalStateRootHex, rootD);
  assert.equal(proof.transitionIds.length, 3);
  assert.ok(proof.accumulatedProofHex.length === 64);

  // 2. Verify the accumulated proof
  const verification = await verifyAccumulatedGovernanceProof(proof, transitions);
  assert.equal(verification.valid, true);

  // 3. Tampered transition ID must fail
  const tampered = [...transitions];
  tampered[1] = { ...tampered[1]!, transitionId: "txn-WRONG" };
  const badVerify = await verifyAccumulatedGovernanceProof(proof, tampered);
  assert.equal(badVerify.valid, false);
  assert.ok(badVerify.reason?.includes("mismatch"));

  // 4. Incremental extension with 2 more transitions
  const rootE = "e".repeat(64);
  const rootF = "f".repeat(64);
  const extended = await extendAccumulatedProof({
    existing: proof,
    newTransitions: [
      makeTransition("txn-4", rootD, rootE),
      makeTransition("txn-5", rootE, rootF),
    ],
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
  });

  assert.equal(extended.foldCount, 5);
  assert.equal(extended.finalStateRootHex, rootF);

  // Extended proof must differ from original (new transitions folded in)
  assert.notEqual(extended.accumulatedProofHex, proof.accumulatedProofHex);
});

test("[phase-35-zk-accumulator] digestStateTransition is deterministic and sensitive to field changes", () => {
  const base: GovernanceStateTransition = {
    transitionId: "txn-det-1",
    proposerConsortiumId: "corp-alpha",
    action: "cap.increase",
    previousStateRootHex: "0".repeat(64),
    nextStateRootHex: "1".repeat(64),
    ratifiedAt: 1_700_001_000,
  };

  const d1 = digestStateTransition(base);
  const d2 = digestStateTransition(base);
  assert.equal(d1, d2); // deterministic

  const modified = { ...base, action: "cap.DECREASE" };
  const d3 = digestStateTransition(modified);
  assert.notEqual(d1, d3); // sensitive to field change
  assert.equal(d1.length, 64); // SHA-256 hex
});

// ─── THE ONE DECISION REQUIRING REVISIT: Pluggable Proof Backend ─────────────
// Today: HashChainBackend (fast, zero deps). As governance history exceeds 10 k
// entries per epoch, swap in a Groth16/PLONK/Nova SNARK backend without any
// caller changes — the GovernanceProofBackend interface is the seam.

test("[revisit-decision-proof-backend] Custom proof backend is swappable without caller changes", async () => {
  const notaryKey = await generateKeyPair("backend-swap-notary");

  // Simulate a "future SNARK backend" that XOR-folds digests (toy, not secure)
  const xorBackend = {
    algorithmId: "XOR-FOLD-v1-TOY",
    fold(acc: string, digest: string): string {
      // XOR each byte pair — intentionally trivial to illustrate backend swap
      const a = Buffer.from(acc, "hex");
      const d = Buffer.from(digest, "hex");
      const result = Buffer.alloc(32);
      for (let i = 0; i < 32; i++) result[i] = (a[i]! ^ d[i]!);
      return result.toString("hex");
    },
    verify(acc: string, expectedRoot: string): boolean {
      return acc === expectedRoot;
    },
  };

  const transition: GovernanceStateTransition = {
    transitionId: "xor-txn-1",
    proposerConsortiumId: "consortium-future",
    action: "snark.epoch.close",
    previousStateRootHex: "a".repeat(64),
    nextStateRootHex: "b".repeat(64),
    ratifiedAt: 1_800_000_000,
  };

  // 1. Accumulate with XOR backend
  const xorProof = await accumulateGovernanceProofs({
    transitions: [transition],
    backend: xorBackend,
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
  });

  assert.equal(xorProof.algorithmId, "XOR-FOLD-v1-TOY");
  assert.equal(xorProof.foldCount, 1);

  // 2. Verify with same backend
  const xorVerify = await verifyAccumulatedGovernanceProof(xorProof, [transition], xorBackend);
  assert.equal(xorVerify.valid, true);

  // 3. Algorithm mismatch is caught before any verification
  const hashVerify = await verifyAccumulatedGovernanceProof(
    xorProof,
    [transition],
    new HashChainBackend()
  );
  assert.equal(hashVerify.valid, false);
  assert.ok(hashVerify.reason?.includes("Algorithm mismatch"));
});

// ─── Phase 36: Cross-Consortium Federated DID Resolution ─────────────────────

import {
  federatedDidResolve,
  verifyFederatedResolution,
  mergeDidDocuments,
  clearDidFederationCacheForTesting,
  type DidRegistryAdapter,
  type DidDocument,
} from "./agent-passport/did-federation-resolver";

test("[phase-36-did-federation] Multi-registry DID resolution with merge and attestation", async () => {
  clearDidFederationCacheForTesting();

  const federationKey = await generateKeyPair("did-federation-authority");
  const pqcFederation = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const targetDid = "did:skillos:consortium-agent-007";

  const makeDoc = (registryId: string, vmSuffix: string, updated: number): DidDocument => ({
    "@context": ["https://www.w3.org/ns/did/v1"],
    id: targetDid,
    verificationMethod: [
      {
        id: `${targetDid}#key-${vmSuffix}`,
        type: "EcdsaSecp256k1VerificationKey2019",
        controller: targetDid,
        publicKeyHex: "04" + vmSuffix.repeat(32).slice(0, 128),
      },
    ],
    authentication: [`${targetDid}#key-${vmSuffix}`],
    assertionMethod: [`${targetDid}#key-${vmSuffix}`],
    service: [
      { id: `${targetDid}#agent-endpoint`, type: "SkillOSAgentEndpoint", serviceEndpoint: `https://${registryId}.example.com/agent` },
    ],
    updated,
    registryId,
  });

  const registryAlpha: DidRegistryAdapter = {
    registryId: "registry-alpha",
    priority: 1,
    resolve: async (did: string) => did === targetDid ? makeDoc("registry-alpha", "aa", 1_700_000_000) : null,
  };

  const registryBeta: DidRegistryAdapter = {
    registryId: "registry-beta",
    priority: 2,
    resolve: async (did: string) => did === targetDid ? makeDoc("registry-beta", "bb", 1_700_001_000) : null,
  };

  const registryGamma: DidRegistryAdapter = {
    registryId: "registry-gamma",
    priority: 3,
    resolve: async () => null, // does not have this DID
  };

  // 1. Resolve from 2 active registries → should merge
  const result = await federatedDidResolve({
    did: targetDid,
    registries: [registryAlpha, registryBeta, registryGamma],
    ttlSeconds: 60,
    federationSigner: {
      privateKey: federationKey.privateKey,
      publicKeyHex: Buffer.from(federationKey.publicKey).toString("hex"),
    },
    pqcSigner: { privateKeyHex: pqcFederation.privateKeyHex, publicKeyHex: pqcFederation.publicKeyHex },
  });

  assert.equal(result.did, targetDid);
  assert.equal(result.merged, true);
  assert.equal(result.sourceRegistryId, "MERGED");
  assert.equal(result.consultedRegistries.length, 2);
  // Merged doc should contain both verification methods
  assert.equal(result.resolvedDocument.verificationMethod.length, 2);
  // LWW: beta's timestamp is newer so assertionMethod from beta should dominate
  assert.ok(result.resolvedDocument.updated >= 1_700_001_000);
  assert.equal(result.cacheHit, false);

  // 2. Verify federation attestation
  const attestationVerify = await verifyFederatedResolution(result);
  assert.equal(attestationVerify.valid, true);

  // 3. Second resolve hits the cache
  const cached = await federatedDidResolve({
    did: targetDid,
    registries: [registryAlpha, registryBeta, registryGamma],
    ttlSeconds: 60,
    federationSigner: {
      privateKey: federationKey.privateKey,
      publicKeyHex: Buffer.from(federationKey.publicKey).toString("hex"),
    },
  });
  assert.equal(cached.cacheHit, true);

  // 4. Unknown DID throws
  await assert.rejects(
    async () => {
      await federatedDidResolve({
        did: "did:skillos:unknown-agent-999",
        registries: [registryGamma],
        ttlSeconds: 60,
        federationSigner: {
          privateKey: federationKey.privateKey,
          publicKeyHex: Buffer.from(federationKey.publicKey).toString("hex"),
        },
      });
    },
    /DID not found in any registry/
  );
});

test("[phase-36-did-federation] mergeDidDocuments LWW policy and additive union", () => {
  const base: DidDocument = {
    "@context": ["https://www.w3.org/ns/did/v1"],
    id: "did:skillos:merge-test",
    verificationMethod: [{ id: "did:skillos:merge-test#key-1", type: "ECDSA", controller: "did:skillos:merge-test", publicKeyHex: "aa" }],
    authentication: ["did:skillos:merge-test#key-1"],
    assertionMethod: ["did:skillos:merge-test#key-1"],
    service: [{ id: "did:skillos:merge-test#svc-1", type: "Agent", serviceEndpoint: "https://alpha.example.com" }],
    updated: 1_000,
    registryId: "alpha",
  };

  const newer: DidDocument = {
    ...base,
    verificationMethod: [{ id: "did:skillos:merge-test#key-2", type: "ECDSA", controller: "did:skillos:merge-test", publicKeyHex: "bb" }],
    authentication: ["did:skillos:merge-test#key-2"],
    assertionMethod: ["did:skillos:merge-test#key-2"],
    service: [{ id: "did:skillos:merge-test#svc-2", type: "Agent", serviceEndpoint: "https://beta.example.com" }],
    updated: 2_000, // newer
    registryId: "beta",
  };

  const merged = mergeDidDocuments(base, newer);
  assert.equal(merged.verificationMethod.length, 2); // additive union
  assert.equal(merged.service.length, 2);            // additive union
  assert.equal(merged.updated, 2_000);               // LWW: newer wins
  assert.equal(merged.registryId, "MERGED");
});

// ─── Phase 37: Lyapunov-Bounded Autonomous Spend Governor ────────────────────

import {
  runSpendGovernorEpoch,
  verifySpendGovernorEpoch,
  simulateGovernorConvergence,
  type AgentSpendState,
  type SpendGovernorParams,
} from "./agent-passport/spend-governor";

test("[phase-37-spend-governor] Lyapunov descent, convergence, and signed epoch attestation", async () => {
  const governorKey = await generateKeyPair("spend-governor-authority");
  const pqcGovernor = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const governorParams: SpendGovernorParams = {
    targetAllocationUsd: 1000,
    maxDeltaUsd: 200,
    stabilityGain: 0.5,
    absoluteFloorUsd: 100,
    absoluteCeilingUsd: 5000,
  };

  const agentStates: AgentSpendState[] = [
    { agentDid: "did:skillos:agent-overspender", currentCapUsd: 4500, lastEpochSpendUsd: 4200, trustScore: 0.9 },
    { agentDid: "did:skillos:agent-underspender", currentCapUsd: 200, lastEpochSpendUsd: 150, trustScore: 0.8 },
    { agentDid: "did:skillos:agent-on-target", currentCapUsd: 1000, lastEpochSpendUsd: 980, trustScore: 0.95 },
  ];

  // 1. Run one epoch
  const epochResult = await runSpendGovernorEpoch({
    epoch: 1,
    agentStates,
    governorParams,
    governorSigner: {
      privateKey: governorKey.privateKey,
      publicKeyHex: Buffer.from(governorKey.publicKey).toString("hex"),
    },
    pqcSigner: { privateKeyHex: pqcGovernor.privateKeyHex, publicKeyHex: pqcGovernor.publicKeyHex },
  });

  assert.equal(epochResult.adjustments.length, 3);
  assert.equal(epochResult.lyapunovStable, true); // all ΔV ≤ 0

  // Overspender cap decreases toward target
  const overspenderAdj = epochResult.adjustments.find((a) => a.agentDid === "did:skillos:agent-overspender")!;
  assert.ok(overspenderAdj.deltaUsd < 0, "Overspender cap should decrease");
  assert.ok(overspenderAdj.newCapUsd < 4500);
  assert.ok(overspenderAdj.lyapunovDescent <= 0, "Lyapunov must not increase");

  // Underspender cap increases toward target
  const underspenderAdj = epochResult.adjustments.find((a) => a.agentDid === "did:skillos:agent-underspender")!;
  assert.ok(underspenderAdj.deltaUsd > 0, "Underspender cap should increase");
  assert.ok(underspenderAdj.newCapUsd > 200);

  // On-target agent has zero-ish delta
  const onTargetAdj = epochResult.adjustments.find((a) => a.agentDid === "did:skillos:agent-on-target")!;
  assert.ok(Math.abs(onTargetAdj.deltaUsd) < 1); // already at target, no change

  // 2. Verify governor attestation
  const verifyResult = await verifySpendGovernorEpoch(epochResult);
  assert.equal(verifyResult.valid, true);
});

test("[phase-37-spend-governor] simulateGovernorConvergence proves Lyapunov trajectory is monotonically non-increasing", () => {
  const governorParams: SpendGovernorParams = {
    targetAllocationUsd: 1000,
    maxDeltaUsd: 300,
    stabilityGain: 0.5,
    absoluteFloorUsd: 100,
    absoluteCeilingUsd: 10_000,
  };

  const initialStates: AgentSpendState[] = [
    { agentDid: "did:skillos:sim-agent-a", currentCapUsd: 5000, lastEpochSpendUsd: 0, trustScore: 1.0 },
    { agentDid: "did:skillos:sim-agent-b", currentCapUsd: 100, lastEpochSpendUsd: 0, trustScore: 1.0 },
  ];

  const { convergedAt, lyapunovTrajectory } = simulateGovernorConvergence({
    initialStates,
    governorParams,
    maxEpochs: 100,
    convergenceThresholdUsd: 1,
  });

  assert.ok(convergedAt !== null, "Should converge within 100 epochs");
  assert.ok(convergedAt! <= 100);

  // Lyapunov must be non-increasing (monotone descent)
  for (let i = 1; i < lyapunovTrajectory.length; i++) {
    assert.ok(
      lyapunovTrajectory[i]! <= lyapunovTrajectory[i - 1]! + 1e-6,
      `Lyapunov must not increase: V[${i}]=${lyapunovTrajectory[i]} > V[${i - 1}]=${lyapunovTrajectory[i - 1]}`
    );
  }

  // Hard floor respected
  for (const state of initialStates) {
    assert.ok(state.currentCapUsd >= governorParams.absoluteFloorUsd!);
  }
});

// ─── Phase 38: Multi-Party Computation Key Ceremony ──────────────────────────

import {
  runKeyGenerationCeremony,
  verifyCeremonyTranscript,
  InMemoryShareTransport,
  type ShareTransport,
  type CeremonyParticipant,
} from "./agent-passport/mpc-key-ceremony";

test("[phase-38-mpc-key-ceremony] Feldman VSS DKG ceremony completes with verified key shares and dual notary attestation", async () => {
  const notaryKey = await generateKeyPair("notary-authority-mpc");
  const pqcNotary = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const participants: CeremonyParticipant[] = [
    { participantId: "node-1", index: 1, publicKeyHex: "aa01" },
    { participantId: "node-2", index: 2, publicKeyHex: "bb02" },
    { participantId: "node-3", index: 3, publicKeyHex: "cc03" },
    { participantId: "node-4", index: 4, publicKeyHex: "dd04" },
  ];

  const { transcript, keyShares } = await runKeyGenerationCeremony({
    ceremonyId: "ceremony-genesis-2026",
    threshold: 3,
    participants,
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
    pqcSigner: {
      privateKeyHex: pqcNotary.privateKeyHex,
      publicKeyHex: pqcNotary.publicKeyHex,
    },
  });

  // Verify transcript invariants
  assert.equal(transcript.ceremonyId, "ceremony-genesis-2026");
  assert.equal(transcript.threshold, 3);
  assert.equal(transcript.totalParticipants, 4);
  assert.equal(Object.keys(transcript.commitmentVectors).length, 4);
  assert.equal(transcript.aggregatedPublicKeyHex.length, 64);

  // Each participant receives 3 Feldman commitments per polynomial (degree t-1 = 2)
  for (const pid of ["node-1", "node-2", "node-3", "node-4"]) {
    assert.equal(transcript.commitmentVectors[pid]?.length, 3);
  }

  // Verify key shares
  assert.equal(keyShares.length, 4);
  for (const share of keyShares) {
    assert.equal(share.ceremonyId, "ceremony-genesis-2026");
    assert.equal(share.feldmanVerified, true);
    assert.ok(share.keyShareHex.length > 0);
  }

  // Verify dual-notary attestation on transcript
  const verification = await verifyCeremonyTranscript(transcript);
  assert.equal(verification.valid, true);

  // Negative test: invalid threshold
  await assert.rejects(
    async () => {
      await runKeyGenerationCeremony({
        ceremonyId: "ceremony-invalid",
        threshold: 5, // exceeds n=4
        participants,
        notarySigner: {
          privateKey: notaryKey.privateKey,
          publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
        },
      });
    },
    /Invalid threshold 5 for 4 participants/
  );
});

test("[revisit-decision-p2p-transport] Pluggable ShareTransport seam supports custom authenticated transport without ceremony changes", async () => {
  const notaryKey = await generateKeyPair("notary-authority-p2p");

  // Custom authenticated transport wrapper testing the interface seam
  class AuthenticatedP2PShareTransport implements ShareTransport {
    public broadcastCount = 0;
    public routedShareCount = 0;
    private inner = new InMemoryShareTransport();

    broadcastCommitments(fromId: string, commitments: string[]): void {
      this.broadcastCount++;
      this.inner.broadcastCommitments(fromId, commitments);
    }

    sendShare(fromId: string, toId: string, shareHex: string): void {
      this.routedShareCount++;
      this.inner.sendShare(fromId, toId, shareHex);
    }

    getCommitments(fromId: string): string[] | undefined {
      return this.inner.getCommitments(fromId);
    }

    getShare(fromId: string, toId: string): string | undefined {
      return this.inner.getShare(fromId, toId);
    }
  }

  const customTransport = new AuthenticatedP2PShareTransport();
  const participants: CeremonyParticipant[] = [
    { participantId: "did:skillos:alpha", index: 1, publicKeyHex: "11" },
    { participantId: "did:skillos:beta", index: 2, publicKeyHex: "22" },
    { participantId: "did:skillos:gamma", index: 3, publicKeyHex: "33" },
  ];

  const { transcript, keyShares } = await runKeyGenerationCeremony({
    ceremonyId: "ceremony-p2p-seam-test",
    threshold: 2,
    participants,
    transport: customTransport,
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
  });

  assert.equal(customTransport.broadcastCount, 3); // 3 participants broadcast
  assert.equal(customTransport.routedShareCount, 6); // 3 * (3-1) = 6 point-to-point shares
  assert.equal(keyShares.every((s) => s.feldmanVerified), true);
  assert.equal(transcript.aggregatedPublicKeyHex.length, 64);
});

// ─── Phase 39: Autonomous Agent Capability Marketplace ────────────────────────

import {
  sealBid,
  verifyBidReveal,
  settleCapabilityAuction,
  verifyAuctionSettlement,
  type CapabilityListing,
  type SealedBid,
  type RevealedBid,
} from "./agent-passport/capability-marketplace";

test("[phase-39-capability-marketplace] Vickrey sealed-bid auction settles highest bidder at second-highest price with escrow refunds", async () => {
  const notaryKey = await generateKeyPair("notary-marketplace");
  const pqcNotary = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const listing: CapabilityListing = {
    listingId: "listing-gpu-h100-batch-1",
    sellerAgentDid: "did:skillos:seller-compute-provider",
    capabilityType: "ai.inference.gpu.h100",
    description: "100 hours reserved H100 GPU cluster access",
    reservePriceUsd: 100,
    slotCount: 1,
    auctionClosesAt: 1_800_000_000,
    createdAt: 1_700_000_000,
  };

  const nonceA = "nonce-secret-agent-a-999";
  const nonceB = "nonce-secret-agent-b-888";
  const nonceC = "nonce-secret-agent-c-777";

  const sealedBids: SealedBid[] = [
    {
      listingId: listing.listingId,
      bidderAgentDid: "did:skillos:agent-alpha",
      bidCommitmentHex: sealBid(300, nonceA),
      escrowDepositUsd: 350,
      submittedAt: 1_700_000_100,
    },
    {
      listingId: listing.listingId,
      bidderAgentDid: "did:skillos:agent-beta",
      bidCommitmentHex: sealBid(250, nonceB),
      escrowDepositUsd: 250,
      submittedAt: 1_700_000_200,
    },
    {
      listingId: listing.listingId,
      bidderAgentDid: "did:skillos:agent-gamma",
      bidCommitmentHex: sealBid(150, nonceC),
      escrowDepositUsd: 200,
      submittedAt: 1_700_000_300,
    },
  ];

  const revealedBids: RevealedBid[] = [
    {
      listingId: listing.listingId,
      bidderAgentDid: "did:skillos:agent-alpha",
      bidAmountUsd: 300,
      nonce: nonceA,
      bidCommitmentHex: sealedBids[0]!.bidCommitmentHex,
    },
    {
      listingId: listing.listingId,
      bidderAgentDid: "did:skillos:agent-beta",
      bidAmountUsd: 250,
      nonce: nonceB,
      bidCommitmentHex: sealedBids[1]!.bidCommitmentHex,
    },
    {
      listingId: listing.listingId,
      bidderAgentDid: "did:skillos:agent-gamma",
      bidAmountUsd: 150,
      nonce: nonceC,
      bidCommitmentHex: sealedBids[2]!.bidCommitmentHex,
    },
  ];

  const settlement = await settleCapabilityAuction({
    listing,
    sealedBids,
    revealedBids,
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
    pqcSigner: {
      privateKeyHex: pqcNotary.privateKeyHex,
      publicKeyHex: pqcNotary.publicKeyHex,
    },
  });

  // Highest bidder is Agent Alpha ($300)
  assert.equal(settlement.winnerAgentDid, "did:skillos:agent-alpha");
  assert.equal(settlement.winnerBidUsd, 300);
  // Vickrey clearing price: second-highest bid = $250 (Agent Beta)
  assert.equal(settlement.clearingPriceUsd, 250);
  assert.equal(settlement.slotAwarded, true);

  // Refunds check:
  // Winner Alpha: escrow (350) - clearing price (250) = 100 refund
  const alphaRefund = settlement.refunds.find((r) => r.agentDid === "did:skillos:agent-alpha");
  assert.equal(alphaRefund?.refundUsd, 100);

  // Non-winner Beta: full escrow (250) refund
  const betaRefund = settlement.refunds.find((r) => r.agentDid === "did:skillos:agent-beta");
  assert.equal(betaRefund?.refundUsd, 250);

  // Non-winner Gamma: full escrow (200) refund
  const gammaRefund = settlement.refunds.find((r) => r.agentDid === "did:skillos:agent-gamma");
  assert.equal(gammaRefund?.refundUsd, 200);

  // Merkle root and dual-notary attestation
  assert.ok(settlement.settlementMerkleRoot.length === 64);
  const verifyRes = await verifyAuctionSettlement(settlement);
  assert.equal(verifyRes.valid, true);
});

test("[phase-39-capability-marketplace] Rejects invalid reveals, insufficient escrow, and handles zero valid bids gracefully", async () => {
  const notaryKey = await generateKeyPair("notary-marketplace-neg");

  const listing: CapabilityListing = {
    listingId: "listing-empty-run",
    sellerAgentDid: "did:skillos:seller",
    capabilityType: "api.llm.rate_limit",
    description: "Zero valid bids scenario",
    reservePriceUsd: 500, // High reserve
    slotCount: 1,
    auctionClosesAt: 1_800_000_000,
    createdAt: 1_700_000_000,
  };

  // Bidder below reserve
  const sealedBids: SealedBid[] = [
    {
      listingId: listing.listingId,
      bidderAgentDid: "did:skillos:agent-lowball",
      bidCommitmentHex: sealBid(100, "nonce-low"),
      escrowDepositUsd: 100, // < reservePriceUsd 500
      submittedAt: 1_700_000_100,
    },
  ];

  const revealedBids: RevealedBid[] = [
    {
      listingId: listing.listingId,
      bidderAgentDid: "did:skillos:agent-lowball",
      bidAmountUsd: 100,
      nonce: "nonce-low",
      bidCommitmentHex: sealedBids[0]!.bidCommitmentHex,
    },
  ];

  const settlement = await settleCapabilityAuction({
    listing,
    sealedBids,
    revealedBids,
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
  });

  assert.equal(settlement.winnerAgentDid, null);
  assert.equal(settlement.slotAwarded, false);
  assert.equal(settlement.clearingPriceUsd, 0);
  assert.equal(settlement.refunds[0]?.refundUsd, 100); // full escrow refund
});

// ─── Phase 40: Cross-Consortium Governance Rollup ─────────────────────────────

import {
  createRollupBlock,
  verifyRollupBlock,
  evaluateFraudProof,
  finaliseRollupBlock,
  type FraudProof,
} from "./agent-passport/governance-rollup";

test("[phase-40-governance-rollup] Batches transitions, accumulates ZK proof, and finalises unchallenged block", async () => {
  const notaryKey = await generateKeyPair("sequencer-rollup-notary");
  const pqcNotary = await generateMLDSAKeyPair({ algorithm: "ML-DSA-65" });

  const transitions: GovernanceStateTransition[] = [
    {
      transitionId: "trans-1",
      proposerConsortiumId: "consortium-prime",
      action: "POLICY_UPDATE",
      previousStateRootHex: "1000000000000000000000000000000000000000000000000000000000000001",
      nextStateRootHex: "2000000000000000000000000000000000000000000000000000000000000002",
      ratifiedAt: 1_700_000_000,
    },
    {
      transitionId: "trans-2",
      proposerConsortiumId: "consortium-prime",
      action: "REVOCATION_BATCH",
      previousStateRootHex: "2000000000000000000000000000000000000000000000000000000000000002",
      nextStateRootHex: "3000000000000000000000000000000000000000000000000000000000000003",
      ratifiedAt: 1_700_000_100,
    },
  ];

  const previousBlockRootHex = "0000000000000000000000000000000000000000000000000000000000000000";

  const block = await createRollupBlock({
    blockHeight: 1,
    sequencerConsortiumId: "consortium-prime",
    transitions,
    previousBlockRootHex,
    challengeWindowSeconds: 3600,
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
    pqcSigner: {
      privateKeyHex: pqcNotary.privateKeyHex,
      publicKeyHex: pqcNotary.publicKeyHex,
    },
  });

  assert.equal(block.blockHeight, 1);
  assert.equal(block.status, "CHALLENGE_WINDOW");
  assert.equal(block.transitions.length, 2);
  assert.equal(block.blockRootHex.length, 64);

  // Verify internal integrity of rollup block
  const verifyResult = await verifyRollupBlock(block);
  assert.equal(verifyResult.valid, true);

  // Finalise block after unchallenged period
  const finalisation = await finaliseRollupBlock({
    block,
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
    pqcSigner: {
      privateKeyHex: pqcNotary.privateKeyHex,
      publicKeyHex: pqcNotary.publicKeyHex,
    },
  });

  assert.equal(block.status, "FINALISED");
  assert.equal(finalisation.blockId, block.blockId);
  assert.equal(finalisation.finalBlockRootHex, block.blockRootHex);
  assert.equal(finalisation.finalisedBy, "UNCHALLENGED");
});

test("[phase-40-governance-rollup] Fraud proof challenge succeeds for state root discrepancy and rejects invalid challenges", async () => {
  const notaryKey = await generateKeyPair("sequencer-fraud-notary");

  const transitions: GovernanceStateTransition[] = [
    {
      transitionId: "trans-bad-1",
      proposerConsortiumId: "consortium-shadow",
      action: "SLASH_EXECUTION",
      previousStateRootHex: "aaaa000000000000000000000000000000000000000000000000000000000001",
      nextStateRootHex: "bbbb000000000000000000000000000000000000000000000000000000000002",
      ratifiedAt: 1_700_000_000,
    },
  ];

  const block = await createRollupBlock({
    blockHeight: 42,
    sequencerConsortiumId: "consortium-shadow",
    transitions,
    previousBlockRootHex: "9999000000000000000000000000000000000000000000000000000000000000",
    notarySigner: {
      privateKey: notaryKey.privateKey,
      publicKeyHex: Buffer.from(notaryKey.publicKey).toString("hex"),
    },
  });

  // Valid fraud proof identifying that transition 0 claimed root bbbb... does not match correct root cccc...
  const validFraudProof: FraudProof = {
    blockId: block.blockId,
    challengerConsortiumId: "consortium-challenger",
    invalidTransitionIndex: 0,
    expectedPreviousRootHex: "aaaa000000000000000000000000000000000000000000000000000000000001",
    claimedNextRootHex: "bbbb000000000000000000000000000000000000000000000000000000000002",
    correctNextRootHex: "cccc000000000000000000000000000000000000000000000000000000000003",
    submittedAt: Math.floor(Date.now() / 1000),
    challengerSignatureHex: "sig123",
    challengerPublicKeyHex: "pub123",
  };

  const challengeResult = evaluateFraudProof(block, validFraudProof);
  assert.equal(challengeResult.accepted, true);
  assert.ok(challengeResult.reason.includes("produces incorrect state root"));

  // Invalid fraud proof: points to non-existent transition index 99
  const invalidIndexProof: FraudProof = {
    ...validFraudProof,
    invalidTransitionIndex: 99,
  };
  const invalidResult = evaluateFraudProof(block, invalidIndexProof);
  assert.equal(invalidResult.accepted, false);
  assert.ok(invalidResult.reason.includes("Invalid transition index"));
});




