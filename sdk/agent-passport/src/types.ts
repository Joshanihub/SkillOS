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
  };
  policyVersion?: string;
  parentPassport?: string; // Raw parent JWT if delegating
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
