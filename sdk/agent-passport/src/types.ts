/**
 * @skillos/agent-passport — Types & Schemas
 *
 * Interoperability Version: 1.0.0
 * Cryptographic Primitive: Ed25519 (EdDSA) / RFC 8032 / RFC 7519
 */

export type AuthorizationDecision =
  | 'ALLOW'
  | 'DENY'
  | 'REQUIRE_APPROVAL'
  | 'INCONCLUSIVE';

export type ExecutionOutcome =
  | 'COMPLETED'
  | 'FAILED'
  | 'NOT_EXECUTED'
  | 'INCONCLUSIVE';

export type Capability = string;
export type ResourceScope = string;

export interface MoneyAmount {
  currency: string;
  amount: string;
}

export interface PassportConstraints {
  expiresAt: string; // RFC 3339 timestamp
  maxSpend?: MoneyAmount;
  maxActions?: number;
  humanApprovalRequired?: Capability[];
  rateLimit?: {
    actions: number;
    windowSeconds: number;
  };
  allowedIpRanges?: string[];
  allowedTimeWindows?: Array<{
    startTime: string; // HH:MM
    endTime: string;   // HH:MM
    timezone: string;  // IANA timezone
  }>;
  thresholdApproval?: {
    threshold: number;
    approverPublicKeys: string[];
    scheme?: 'ed25519' | 'bls12-381' | 'bls12-381-dkg' | 'bls12-381-pedersen-dkg';
  };
}

export interface ThresholdSignature {
  signerPublicKey: string;
  signature: string; // Ed25519 signature over unsigned token
  signedAt?: string;
  keyId?: string;
}

export interface BlsAggregateSignature {
  scheme: 'bls12-381';
  aggregateSignature: string; // 48-byte hex (96 hex chars)
  signerPublicKeys: string[]; // 96-byte hex public keys of participating signers
  signedAt?: string;
}

export interface BlsGroupThresholdEnvelope {
  scheme: 'bls12-381-dkg' | 'bls12-381-pedersen-dkg';
  groupSignature?: string; // 48-byte hex (96 hex chars)
  groupSignatureHex?: string;
  groupPublicKey?: string; // 96-byte hex (192 hex chars)
  groupPublicKeyHex?: string;
  participatingIndices?: number[];
  participantIndices?: number[];
  threshold?: number;
  signedAt?: string;
  token?: string;
}

export interface ThresholdPassportEnvelope {
  token: string;
  thresholdSignatures?: ThresholdSignature[];
  blsAggregateSignature?: BlsAggregateSignature;
  groupThresholdEnvelope?: BlsGroupThresholdEnvelope;
}

export interface AgentIdentity {
  id: string;
  name: string;
  clientId: string;
  version: string;
  platform: string;
}

export interface DelegationReference {
  jti: string;
  signature: string;
  issuer: string;
}

export interface JWTStandardClaims {
  iss: string;
  sub: string;
  aud: string;
  iat: number;
  exp: number;
  nbf?: number;
  jti: string;
}

export interface PassportCustomClaims {
  agent: AgentIdentity;
  purpose: string;
  capabilities: Capability[];
  resources: ResourceScope[];
  constraints: PassportConstraints;
  policyVersion: string;
  delegationChain: DelegationReference[];
  revocationEpoch?: number;
  parentPassportJti?: string;
  statusListIndex?: number;
  revocationWitness?: import('./revocation-accumulator.js').RevocationWitness;
  thresholdSignatures?: ThresholdSignature[];
  blsAggregateSignature?: BlsAggregateSignature;
  groupThresholdEnvelope?: BlsGroupThresholdEnvelope;
}

export type PassportClaims = JWTStandardClaims & PassportCustomClaims;

export interface IssuePassportParams {
  agent: {
    id?: string;
    name: string;
    clientId: string;
    version: string;
    platform: string;
  };
  purpose: string;
  capabilities: Capability[];
  resources: ResourceScope[];
  constraints?: {
    durationSeconds?: number;
    expiresAt?: string;
    maxSpend?: MoneyAmount;
    maxActions?: number;
    humanApprovalRequired?: Capability[];
    rateLimit?: {
      actions: number;
      windowSeconds: number;
    };
    allowedIpRanges?: string[];
    allowedTimeWindows?: Array<{
      startTime: string;
      endTime: string;
      timezone: string;
    }>;
    thresholdApproval?: {
      threshold: number;
      approverPublicKeys: string[];
      scheme?: 'ed25519' | 'bls12-381' | 'bls12-381-dkg';
    };
  };
  policyVersion?: string;
  parentPassport?: string; // Raw parent JWT if delegating
  parentThresholdSignatures?: ThresholdSignature[];
  parentBlsAggregateSignature?: BlsAggregateSignature;
  parentGroupThresholdEnvelope?: BlsGroupThresholdEnvelope;
  statusListIndex?: number;
  revocationWitness?: import('./revocation-accumulator.js').RevocationWitness;
  thresholdSignatures?: ThresholdSignature[];
  blsAggregateSignature?: BlsAggregateSignature;
  groupThresholdEnvelope?: BlsGroupThresholdEnvelope;
  issuer?: string;
  subject?: string;
  audience?: string;
}

export interface DecisionRequest {
  passport: string; // JWS token
  action: Capability;
  resource: ResourceScope;
  intent: string;
  context?: {
    requestIp?: string;
    userAgent?: string;
    timestamp?: string;
    spendAmount?: MoneyAmount;
    metadata?: Record<string, unknown>;
  };
}

export interface DecisionResponse {
  decision: AuthorizationDecision;
  decisionId: string;
  passportJti: string;
  policyVersion: string;
  reason?: string;
  grantToken?: string; // Short-lived single-use grant if ALLOW
  requiredApprovals?: string[];
  evaluatedAt: string;
}

export interface EvidenceReceipt {
  receiptId: string;
  specVersion: '1.0';
  decisionId: string;
  passportJti: string;
  capability: Capability;
  resource: ResourceScope;
  intent: string;
  decision: AuthorizationDecision;
  outcome: ExecutionOutcome;
  requestDigest: string; // SHA-256
  responseDigest: string; // SHA-256
  startedAt: string;
  completedAt: string;
  durationMs: number;
  cost?: MoneyAmount;
  signerPublicKey: string; // Hex or base64url Ed25519 public key
  signature: string; // Hex or base64url Ed25519 signature
}

export interface VerificationOptions {
  publicKey?: Uint8Array | string; // 32-byte Ed25519 public key
  expectedAudience?: string;
  checkRevocation?: boolean;
  /** Trusted 32-byte Merkle accumulator root hash for air-gapped non-revocation verification */
  trustedAccumulatorRoot?: string;
  /** Optional override or witness for status list verification */
  revocationWitness?: import('./revocation-accumulator.js').RevocationWitness;
  /** Optional co-signatures submitted with passport verification */
  thresholdSignatures?: ThresholdSignature[];
  /** Optional BLS aggregate signature submitted with passport verification */
  blsAggregateSignature?: BlsAggregateSignature;
  /** Optional BLS DKG group threshold envelope submitted with passport verification */
  groupThresholdEnvelope?: BlsGroupThresholdEnvelope;
  toleranceSeconds?: number;
  now?: number; // Unix timestamp override for testing
}

export interface VerificationResult {
  valid: boolean;
  reason?: string;
  claims?: PassportClaims;
}

export interface ClientConfig {
  apiUrl?: string;
  apiKey?: string;
  signingKey?: {
    privateKey: Uint8Array | string;
    publicKey: Uint8Array | string;
    keyId: string;
  };
  /** Optional hardware-backed or custom KeySigner (PKCS#11 / WebCrypto TPM) */
  signer?: import('./hardware-signer.js').KeySigner;
  defaultAudience?: string;
  defaultIssuer?: string;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  resetAt: string;
}

export interface ProviderExecuteParams {
  capability: Capability;
  resource: ResourceScope;
  intent: string;
  method?: string;
  endpoint?: string;
  payload?: unknown;
  headers?: Record<string, string>;
  [key: string]: unknown;
}

export interface ProviderExecuteResult<T = unknown> {
  success: boolean;
  data?: T;
  evidence: EvidenceReceipt;
  rateLimit?: RateLimitInfo;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}
