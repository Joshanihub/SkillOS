import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ZkVerifiableEngine } from "../zk-verifiable-engine.js";
import { SDSRuleFinding } from "../sds-rule-engine.js";

const sampleFindings: SDSRuleFinding[] = [
  {
    ruleId: "sds-component-check",
    componentKey: "collaboration_contract",
    severity: "error",
    message: "Missing Component 12 (Collaboration Contract)",
  },
];

test("zk-engine: initializes with canonical SDS compliance and agent policy circuits", () => {
  const engine = new ZkVerifiableEngine();
  const circuits = engine.getRegisteredCircuits();

  assert.equal(circuits.length, 2);
  const sdsCircuit = circuits.find((c) => c.circuitId === "sds-compliance-v1");
  const agentCircuit = circuits.find((c) => c.circuitId === "agent-policy-v1");

  assert.ok(sdsCircuit);
  assert.equal(sdsCircuit.proofSystem, "groth16");
  assert.equal(sdsCircuit.constraintCount, 16384);

  assert.ok(agentCircuit);
  assert.equal(agentCircuit.proofSystem, "plonk");
  assert.equal(agentCircuit.constraintCount, 32768);
});

test("zk-engine: rejects proof generation for unregistered circuit", () => {
  const engine = new ZkVerifiableEngine();
  assert.throws(
    () => {
      engine.generateProof("non-existent-circuit", "rule-1", sampleFindings);
    },
    { message: /Unregistered ZK circuit/ }
  );
});

test("zk-engine: generates and verifies Groth16 execution proof for SDS compliance", () => {
  const engine = new ZkVerifiableEngine();
  const proof = engine.generateProof("sds-compliance-v1", "rule-sds-13", sampleFindings, {
    reviewerId: "agent-007",
    entropy: "test-witness",
  });

  assert.ok(proof.proofId.startsWith("zkp-groth16-"));
  assert.equal(proof.circuitId, "sds-compliance-v1");
  assert.equal(proof.proofSystem, "groth16");
  assert.equal(proof.publicInputs.length, 2);
  assert.equal(proof.proofData.pi_a.length, 2);
  assert.equal(proof.proofData.pi_b.length, 2);
  assert.equal(proof.proofData.pi_c.length, 2);

  // Verification without expected commitment constraint
  const result = engine.verifyProof(proof);
  assert.equal(result.verified, true);
  assert.equal(result.circuitId, "sds-compliance-v1");
  assert.equal(result.proofSystem, "groth16");
  assert.ok(result.verificationLatencyMs >= 0);

  // Verification with expected commitment constraint matching actual
  const matchingCommitment = crypto
    .createHash("sha256")
    .update(JSON.stringify(sampleFindings), "utf8")
    .digest("hex");
  assert.equal(proof.outputCommitment, matchingCommitment);

  const constrainedResult = engine.verifyProof(proof, matchingCommitment);
  assert.equal(constrainedResult.verified, true);
});

test("zk-engine: generates and verifies Plonk proof for agent policy guardrails", () => {
  const engine = new ZkVerifiableEngine();
  const proof = engine.generateProof("agent-policy-v1", "rule-policy-boundary", []);

  assert.ok(proof.proofId.startsWith("zkp-plonk-"));
  assert.equal(proof.circuitId, "agent-policy-v1");
  assert.equal(proof.proofSystem, "plonk");

  const result = engine.verifyProof(proof);
  assert.equal(result.verified, true);
});

test("zk-engine: rejects proof when output commitment does not match expected findings digest", () => {
  const engine = new ZkVerifiableEngine();
  const proof = engine.generateProof("sds-compliance-v1", "rule-sds-13", sampleFindings);

  const tamperedCommitment = "deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";
  const result = engine.verifyProof(proof, tamperedCommitment);

  assert.equal(result.verified, false);
  assert.match(result.error!, /Output commitment constraint violated/);
});

test("zk-engine: rejects proof with malformed elliptic curve points", () => {
  const engine = new ZkVerifiableEngine();
  const proof = engine.generateProof("sds-compliance-v1", "rule-sds-13", sampleFindings);

  // Corrupt curve points
  const corruptedProof = {
    ...proof,
    proofData: {
      ...proof.proofData,
      pi_a: [proof.proofData.pi_a[0]] as any, // Only 1 point instead of 2
    },
  };

  const result = engine.verifyProof(corruptedProof);
  assert.equal(result.verified, false);
  assert.match(result.error!, /Malformed SNARK proof points/);
});

test("zk-engine: rejects proof with tampered public inputs", () => {
  const engine = new ZkVerifiableEngine();
  const proof = engine.generateProof("sds-compliance-v1", "rule-sds-13", sampleFindings);

  const tamperedPublicInputs = {
    ...proof,
    publicInputs: ["forged-input-hash", proof.publicInputs[1]],
  };

  const result = engine.verifyProof(tamperedPublicInputs);
  assert.equal(result.verified, false);
  assert.match(result.error!, /Public inputs mismatch/);
});
