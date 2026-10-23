/**
 * Zero-knowledge telemetry is unavailable.
 *
 * The prior implementation used hash-shaped commitments and length checks,
 * not a cryptographic zero-knowledge proof system. These types remain for
 * stored-data parsing, but generation and verification fail closed until a
 * reviewed proof backend with test vectors is integrated.
 */

export interface ZkRangeProofField {
  fieldLabel: string;
  commitment: string;
  challenge: string;
  responseS: string;
  responseT: string;
  loBoundCommitment: string;
  hiBoundCommitment: string;
  thresholdExceeded: boolean;
  claimedMinScaled: number;
  claimedMaxScaled: number;
}

export interface ZkTelemetryProof {
  proofId: string;
  pseudonymousTenantId: string;
  pseudonymousAgentId: string;
  epoch: number;
  reportingNodeCount: number;
  fieldProofs: ZkRangeProofField[];
  consensusSignals: {
    anomalyScoreThresholdBreached: boolean;
    callRateThresholdBreached: boolean;
    sampleCountSufficient: boolean;
  };
  proverPublicKey: string;
  proverSignature: string;
  proofGeneratedAt: string;
  casUri?: string;
}

export interface ZkRangeVerificationResult {
  proofId: string;
  allFieldsValid: boolean;
  fieldResults: Array<{
    fieldLabel: string;
    valid: boolean;
    thresholdExceeded: boolean;
    reason?: string;
  }>;
  attestationValid: boolean;
  reason?: string;
}

export class ZkTelemetryUnavailableError extends Error {
  readonly code = 'ZK_TELEMETRY_UNAVAILABLE';

  constructor() {
    super('Zero-knowledge telemetry is unavailable until a reviewed proof backend is configured.');
    this.name = 'ZkTelemetryUnavailableError';
  }
}

export async function generateZkTelemetryProof(_params: {
  tenantId: string;
  agentId: string;
  consortiumSalt: string;
  anomalyScore: number;
  meanCallsPerMin: number;
  baselineCallsPerMin: number;
  sampleCount: number;
  epoch: number;
  signerPrivateKey: Uint8Array | string;
  signerPublicKey: string;
  anchorToCas?: boolean;
}): Promise<ZkTelemetryProof> {
  throw new ZkTelemetryUnavailableError();
}

export async function verifyZkTelemetryProof(proof: ZkTelemetryProof): Promise<ZkRangeVerificationResult> {
  const fieldResults = Array.isArray(proof?.fieldProofs)
    ? proof.fieldProofs.map((field) => ({
        fieldLabel: typeof field?.fieldLabel === 'string' ? field.fieldLabel : 'unknown',
        valid: false,
        thresholdExceeded: false,
        reason: 'No cryptographic zero-knowledge verifier is configured.',
      }))
    : [];

  return {
    proofId: typeof proof?.proofId === 'string' ? proof.proofId : 'unavailable',
    allFieldsValid: false,
    fieldResults,
    attestationValid: false,
    reason: 'No cryptographic zero-knowledge verifier is configured; proof is inconclusive.',
  };
}

export async function aggregateZkTelemetryConsensus(
  proofs: ZkTelemetryProof[],
  _options?: { requiredQuorum?: number; anomalyThresholdMajority?: number },
): Promise<{
  epoch: number;
  participatingProofCount: number;
  validProofCount: number;
  consensusAnomalyBreached: boolean;
  consensusCallRateBreached: boolean;
  consensusSamplesSufficient: boolean;
  recommendedAction: 'ALLOW' | 'ESCALATE' | 'TENANT_QUARANTINE';
  privacyPreserved: false;
  verificationStatus: 'UNAVAILABLE';
  reason: string;
}> {
  return {
    epoch: Number.isInteger(proofs[0]?.epoch) ? proofs[0]!.epoch : 0,
    participatingProofCount: proofs.length,
    validProofCount: 0,
    consensusAnomalyBreached: false,
    consensusCallRateBreached: false,
    consensusSamplesSufficient: false,
    recommendedAction: 'ESCALATE',
    privacyPreserved: false,
    verificationStatus: 'UNAVAILABLE',
    reason: 'No cryptographic zero-knowledge verifier is configured; no consensus decision can be trusted.',
  };
}
