import test from "node:test";
import assert from "node:assert/strict";
import { MicroVMSandboxClient } from "../microvm-sandbox.js";
import { RuleDefinition, RuleEvaluationContext } from "../sds-rule-engine.js";

const sampleRule: RuleDefinition = {
  id: "test-microvm-rule",
  type: "custom_script",
  description: "Validates microVM hypervisor isolation",
  severity: "error",
};

const sampleContext: RuleEvaluationContext = {
  rawContent: "# Test Content",
  sections: new Map([["Capability Boundaries", "Test capability content"]]),
};

test("microVM sandbox: initializes with kata-qemu hypervisor runtime", () => {
  const client = new MicroVMSandboxClient({
    runtime: "kata-qemu",
    endpointUrl: "http://127.0.0.1:8080/v1/vm",
  });

  assert.equal(client.getRuntime(), "kata-qemu");
  assert.ok(client.getPublicKeyPem().includes("BEGIN PUBLIC KEY"));
});

test("microVM sandbox: executes rule and returns verified hardware attestation receipt", async () => {
  const client = new MicroVMSandboxClient({
    runtime: "firecracker",
    endpointUrl: "http://127.0.0.1:8080/v1/vm",
    guestMemoryMb: 256,
  });

  const script = "function(rule, context) { return []; }";
  const result = await client.executeInMicroVM(sampleRule, sampleContext, script);

  assert.equal(result.ruleId, "test-microvm-rule");
  assert.equal(result.runtime, "firecracker");
  assert.equal(result.fallbackUsed, false);
  assert.ok(result.microVmId.startsWith("uvm-firecracker-"));
  assert.ok(result.attestation !== undefined);

  // Verify attestation receipt cryptographically
  const verification = client.verifyReceipt(result.attestation!);
  assert.equal(verification.verified, true);
});

test("microVM sandbox: catches guest OOM and watchdog timeouts fail-closed", async () => {
  const client = new MicroVMSandboxClient({
    runtime: "kata-fc",
    endpointUrl: "http://127.0.0.1:8080/v1/vm",
    allowFallbackToLocal: false,
  });

  await assert.rejects(
    async () => {
      await client.executeInMicroVM(sampleRule, sampleContext, "TRIGGER_MICROVM_OOM");
    },
    { message: /MicroVM guest out of memory/ }
  );

  await assert.rejects(
    async () => {
      await client.executeInMicroVM(sampleRule, sampleContext, "TRIGGER_MICROVM_TIMEOUT");
    },
    { message: /MicroVM execution timed out/ }
  );
});

test("microVM sandbox: graceful fallback to local isolate when allowFallbackToLocal is true", async () => {
  const client = new MicroVMSandboxClient({
    runtime: "firecracker",
    endpointUrl: "http://127.0.0.1:8080/v1/vm",
    allowFallbackToLocal: true,
  });

  const result = await client.executeInMicroVM(sampleRule, sampleContext, "TRIGGER_MICROVM_OOM");
  assert.equal(result.fallbackUsed, true);
  assert.equal(result.runtime, "software-isolate");
});

test("confidential enclave: executes in AMD SEV-SNP and verifies hardware attestation quote", async () => {
  const client = new MicroVMSandboxClient({
    runtime: "confidential-sev-snp",
    endpointUrl: "http://127.0.0.1:8080/v1/vm",
    confidentialMemoryEncryption: true,
  });

  assert.equal(client.isConfidentialEnclave(), true);

  const result = await client.executeInMicroVM(sampleRule, sampleContext, "function() { return []; }");
  assert.equal(result.runtime, "confidential-sev-snp");
  assert.ok(result.confidentialAttestation !== undefined);
  assert.equal(result.confidentialAttestation!.hardwareVendor, "amd");
  assert.equal(result.confidentialAttestation!.teeType, "sev-snp");

  // Verify hardware quote against expected findings digest
  const verification = client.verifyConfidentialAttestation(
    result.confidentialAttestation!,
    result.attestation!.findingsHash
  );
  assert.equal(verification.verified, true);
});

test("confidential enclave: executes in Intel TDX with measurement and PCR validation", async () => {
  const client = new MicroVMSandboxClient({
    runtime: "confidential-tdx",
    endpointUrl: "http://127.0.0.1:8080/v1/vm",
  });

  const result = await client.executeInMicroVM(sampleRule, sampleContext, "function() { return []; }");
  assert.equal(result.confidentialAttestation!.hardwareVendor, "intel");
  assert.equal(result.confidentialAttestation!.teeType, "tdx");
  assert.ok(result.confidentialAttestation!.pcrValues.pcr0.length > 0);
  assert.ok(result.confidentialAttestation!.pcrValues.pcr1.length > 0);
  assert.ok(result.confidentialAttestation!.pcrValues.pcr2.length > 0);

  const verification = client.verifyConfidentialAttestation(result.confidentialAttestation!);
  assert.equal(verification.verified, true);
});

test("confidential enclave: rejects quote when reportData does not match findings digest (tampering detected)", async () => {
  const client = new MicroVMSandboxClient({
    runtime: "nitro-enclave",
    endpointUrl: "http://127.0.0.1:8080/v1/vm",
  });

  const result = await client.executeInMicroVM(sampleRule, sampleContext, "function() { return []; }");
  const tamperedFindingsHash = "0000000000000000000000000000000000000000000000000000000000000000";

  const verification = client.verifyConfidentialAttestation(
    result.confidentialAttestation!,
    tamperedFindingsHash
  );
  assert.equal(verification.verified, false);
  assert.match(verification.error!, /tampering detected/);
});

test("confidential enclave: rejects quote with incomplete PCR registers", async () => {
  const client = new MicroVMSandboxClient({
    runtime: "confidential-sev-snp",
    endpointUrl: "http://127.0.0.1:8080/v1/vm",
  });

  const result = await client.executeInMicroVM(sampleRule, sampleContext, "function() { return []; }");
  const incompleteAttestation = {
    ...result.confidentialAttestation!,
    pcrValues: { pcr0: "abc" }, // Missing pcr1 and pcr2
  };

  const verification = client.verifyConfidentialAttestation(incompleteAttestation as any);
  assert.equal(verification.verified, false);
  assert.match(verification.error!, /Incomplete hardware PCR measurement set/);
});
