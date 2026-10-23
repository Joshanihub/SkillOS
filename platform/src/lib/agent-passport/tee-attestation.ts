/**
 * Provider-backed TEE attestation boundary.
 *
 * No Nitro, SGX, or Confidential Space certificate verifier is configured in
 * this module. It therefore cannot create or verify hardware attestations.
 * The API preserves the planned interface while failing closed until a
 * provider adapter and its trust roots are supplied.
 */

export type EnclaveType = "aws-nitro" | "intel-sgx" | "gcp-confidential" | "simulated-tee";

export interface EnclaveMeasurement {
  pcr0: string;
  pcr1: string;
  pcr2: string;
}

export interface EnclaveAttestationDocument {
  attestationId: string;
  enclaveType: EnclaveType;
  measurements: EnclaveMeasurement;
  nonce: string;
  userDataHash: string;
  timestamp: number;
  hardwareSignature: string;
  verified: false;
}

export interface EnclaveVerificationResult {
  valid: false;
  attestationId: string;
  enclaveType: string;
  pcrMatch: false;
  reason: string;
  verifiedAt: string;
}

export class EnclaveAttestationUnavailableError extends Error {
  readonly code = "ATTESTATION_PROVIDER_UNAVAILABLE";

  constructor() {
    super("A provider certificate-chain verifier is required to create a TEE attestation.");
    this.name = "EnclaveAttestationUnavailableError";
  }
}

/** Fail closed: caller-supplied measurements and application signatures are not hardware evidence. */
export async function createEnclaveAttestation(_params: {
  enclaveType: EnclaveType;
  measurements: EnclaveMeasurement;
  agentPublicKey: string;
  nonce?: string;
}): Promise<EnclaveAttestationDocument> {
  throw new EnclaveAttestationUnavailableError();
}

/** Never mark an attestation valid unless a provider trust-chain verifier is installed. */
export async function verifyEnclaveAttestation(
  doc: EnclaveAttestationDocument,
  _expectedPcr0?: string,
): Promise<EnclaveVerificationResult> {
  return {
    valid: false,
    attestationId: typeof doc?.attestationId === "string" ? doc.attestationId : "unavailable",
    enclaveType: typeof doc?.enclaveType === "string" ? doc.enclaveType : "unknown",
    pcrMatch: false,
    reason: "Provider-backed certificate, signature, nonce, freshness, and measurement verification is not configured.",
    verifiedAt: new Date().toISOString(),
  };
}
