import test from "node:test";
import assert from "node:assert/strict";
import {
  PolicyMerkleAnchorRegistry,
  type PolicyLeafSummary,
} from "./policy-merkle-anchor";

const MOCK_POLICIES: PolicyLeafSummary[] = [
  {
    policyHash: "c78bee1369eea66cd7d52183172cb8c1f13506a62e0c5edc15c8ae7671f6623a",
    name: "code_development_v1",
    version: "1.0.0",
    category: "code",
    allowedCapabilities: ["repository.read", "code.analyze", "code.generate"],
    deniedCapabilities: ["secret.export", "production.deploy"],
    requiresApproval: ["repository.write"],
  },
  {
    policyHash: "09b4da28b46f66b2b1cf52e1329af260becbc8304fcf5f89b8e4635969e8e7a0",
    name: "creative_generation_v1",
    version: "1.0.0",
    category: "creative",
    allowedCapabilities: ["creative.generate", "asset.draft"],
    deniedCapabilities: ["production.delete"],
    requiresApproval: ["asset.publish"],
  },
  {
    policyHash: "ce8b98789dbdc9ade3147dab2931517754bf2b894a1eb18c2cad8f62dfcd54de",
    name: "research_analysis_v1",
    version: "1.0.0",
    category: "research",
    allowedCapabilities: ["knowledge.read", "web.search"],
    deniedCapabilities: ["credential.access"],
    requiresApproval: ["data.export"],
  },
  {
    policyHash: "70bb7b2bc0d402062e1b0745537f9b259580ad798fff818b4e51fde7ad198434",
    name: "deployment_infrastructure_v1",
    version: "1.0.0",
    category: "deployment",
    allowedCapabilities: ["deployment.plan", "system.inspect"],
    deniedCapabilities: ["production.destroy"],
    requiresApproval: ["deployment.execute"],
  },
  {
    policyHash: "5032276a2e70600121aef201518dc6b4fff8767fcd2bf9a76db36aa6edf6b338",
    name: "fintech_compliance_v1",
    version: "1.0.0",
    category: "financial",
    allowedCapabilities: ["financial.analyze", "compliance.audit"],
    deniedCapabilities: ["financial.transfer"],
    requiresApproval: ["financial.recommend"],
  },
  {
    policyHash: "69fa3a310ed8cf36a992448390adc169bd02c6ec7c9153c6656ad3459d0f1dee",
    name: "healthcare_clinical_v1",
    version: "1.0.0",
    category: "healthcare",
    allowedCapabilities: ["knowledge.read", "clinical.draft"],
    deniedCapabilities: ["medical.prescribe"],
    requiresApproval: ["clinical.recommend"],
  },
];

test("policy merkle: leaf hash computation is deterministic and canonical", () => {
  const hash1 = PolicyMerkleAnchorRegistry.computeLeafHash(MOCK_POLICIES[0]);
  const hash2 = PolicyMerkleAnchorRegistry.computeLeafHash({
    ...MOCK_POLICIES[0],
    allowedCapabilities: [...MOCK_POLICIES[0].allowedCapabilities].reverse(), // reversed order
  });
  assert.equal(hash1, hash2, "Sorted arrays must produce identical canonical leaf hashes");
});

test("policy merkle: builds tree and generates valid inclusion proofs for all policies", () => {
  const tree = PolicyMerkleAnchorRegistry.buildMerkleTree(MOCK_POLICIES);

  assert.equal(typeof tree.root, "string");
  assert.equal(tree.root.length, 64);
  assert.equal(tree.leaves.length, 6);

  // Verify inclusion proof for every single policy leaf
  for (const leaf of tree.leaves) {
    const proof = tree.proofs.get(leaf.policy.policyHash);
    assert.ok(proof, `Proof must exist for ${leaf.policy.name}`);
    assert.ok(proof.length > 0, "Proof path must be non-empty");

    const isValid = PolicyMerkleAnchorRegistry.verifyProof(leaf.leafHash, proof, tree.root);
    assert.equal(isValid, true, `Proof verification failed for ${leaf.policy.name}`);
  }
});

test("policy merkle: rejects tampered leaf hashes and corrupted proof steps", () => {
  const tree = PolicyMerkleAnchorRegistry.buildMerkleTree(MOCK_POLICIES);
  const firstLeaf = tree.leaves[0];
  const proof = tree.proofs.get(firstLeaf.policy.policyHash)!;

  // Tamper leaf hash
  const tamperedLeafHash = firstLeaf.leafHash.replace(/^./, "f");
  assert.equal(
    PolicyMerkleAnchorRegistry.verifyProof(tamperedLeafHash, proof, tree.root),
    false,
    "Tampered leaf hash must fail verification"
  );

  // Corrupt proof sibling
  const corruptedProof = proof.map((step) => ({
    ...step,
    sibling: step.sibling.replace(/^./, "0"),
  }));
  assert.equal(
    PolicyMerkleAnchorRegistry.verifyProof(firstLeaf.leafHash, corruptedProof, tree.root),
    false,
    "Corrupted proof must fail verification"
  );
});

test("policy merkle: generates and cryptographically verifies Ed25519 Anchor Certificate", () => {
  const keys = PolicyMerkleAnchorRegistry.generateAuthorityKeyPair();
  assert.equal(keys.publicKeyHex.length, 64);
  assert.equal(keys.privateKeyHex.length, 64);

  const cert = PolicyMerkleAnchorRegistry.issueAnchorCertificate({
    epoch: 1,
    policies: MOCK_POLICIES,
    authorityPrivateKeyHex: keys.privateKeyHex,
    authorityPublicKeyHex: keys.publicKeyHex,
    validityDays: 30,
  });

  assert.equal(cert.leafCount, 6);
  assert.equal(cert.epoch, 1);
  assert.ok(cert.signatureHex.length > 0);

  // Cryptographic zero-database verification
  const verification = PolicyMerkleAnchorRegistry.verifyAnchorCertificate(cert, keys.publicKeyHex);
  assert.equal(verification.valid, true);

  // Verify that an inclusion proof in the cert verifies against the cert's root
  const samplePolicy = cert.policies[0];
  assert.equal(
    PolicyMerkleAnchorRegistry.verifyProof(samplePolicy.leafHash, samplePolicy.proof, cert.merkleRoot),
    true
  );
});

test("policy merkle: rejects certificates with tampered signatures or expired validity", () => {
  const keys = PolicyMerkleAnchorRegistry.generateAuthorityKeyPair();
  const cert = PolicyMerkleAnchorRegistry.issueAnchorCertificate({
    epoch: 1,
    policies: MOCK_POLICIES,
    authorityPrivateKeyHex: keys.privateKeyHex,
    authorityPublicKeyHex: keys.publicKeyHex,
    validityDays: 30,
  });

  // Tamper signature
  const tamperedCert = {
    ...cert,
    signatureHex: cert.signatureHex.replace(/^[0-9a-f]{4}/, "dead"),
  };
  const tamperedRes = PolicyMerkleAnchorRegistry.verifyAnchorCertificate(tamperedCert, keys.publicKeyHex);
  assert.equal(tamperedRes.valid, false);

  // Expired certificate
  const expiredCert = {
    ...cert,
    expiresAt: new Date(Date.now() - 1000).toISOString(),
  };
  const expiredRes = PolicyMerkleAnchorRegistry.verifyAnchorCertificate(expiredCert, keys.publicKeyHex);
  assert.equal(expiredRes.valid, false);
  assert.match(expiredRes.reason!, /expired/i);
});

