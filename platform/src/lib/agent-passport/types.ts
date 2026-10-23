/**
 * Agent Passport — Typed delegation tokens for capability-based authorization
 * 
 * Specification Version: 1.0.0
 * Cryptographic Primitive: Ed25519 (EdDSA)
 * Token Format: JWT (JSON Web Token) with custom claims
 * 
 * Design principles:
 * - Offline verification: signature, expiry, constraints checkable locally
 * - Monotonic scope reduction: delegated passports cannot widen capabilities
 * - Audience binding: prevents confused deputy attacks
 * - Short-lived by default: reduces window for abuse
 * - Evidence-linked: every authorization decision references policy hash
 */

/**
 * Authorization decision outcomes
 * 
 * ALLOW: Grant one-time or short-lived execution permit
 * DENY: Explicitly prohibited by policy
 * REQUIRE_APPROVAL: Human confirmation needed before execution
 * INCONCLUSIVE: Insufficient evidence or unavailable policy
 * 
 * Never use boolean authorization - explicit states enable audit clarity
 */
export type AuthorizationDecision =
  | 'ALLOW'
  | 'DENY'
  | 'REQUIRE_APPROVAL'
  | 'INCONCLUSIVE';

/**
 * Execution outcome states for evidence receipts
 */
export type ExecutionOutcome =
  | 'COMPLETED'
  | 'FAILED'
  | 'NOT_EXECUTED'
  | 'INCONCLUSIVE';

/**
 * Standard capability identifiers
 * 
 * Format: domain.action
 * Examples:
 * - repository.read, repository.write
 * - creative.generate, creative.publish
 * - cloud.deploy, cloud.delete
 * - financial.read, financial.transfer (always requires approval)
 */
export type Capability = string;

/**
 * Resource scope identifier
 * 
 * Format: type:identifier or type:identifier:subresource
 * Examples:
 * - project:campaign-42
 * - repository:owner/repo
 * - connector:higgsfield
 * - org:acme-corp:production
 */
export type ResourceScope = string;

/**
 * Money amount with explicit currency and decimal precision
 */
export interface MoneyAmount {
  /** ISO 4217 currency code */
  currency: string;
  /** Decimal string (e.g., "19.99") to avoid floating-point issues */
  amount: string;
}

/**
 * Constraints applied to passport usage
 * 
 * All constraints are evaluated locally before network calls.
 * Constraints from parent delegations are inherited and cannot be relaxed.
 */
export interface PassportConstraints {
  /** RFC 3339 timestamp - hard expiry, no grace period */
  expiresAt: string;

  /** Maximum spend across all actions using this passport */
  maxSpend?: MoneyAmount;

  /** Maximum number of actions (decremented per execution) */
  maxActions?: number;

  /** Actions that require explicit human approval */
  humanApprovalRequired?: Capability[];

  /** Rate limit: max actions per time window */
  rateLimit?: {
    actions: number;
    windowSeconds: number;
  };

  /** IP address constraints (CIDR notation) */
  allowedIpRanges?: string[];

  /** Time-of-day restrictions (ISO 8601 duration format) */
  allowedTimeWindows?: Array<{
    startTime: string; // HH:MM
    endTime: string;   // HH:MM
    timezone: string;  // IANA timezone
  }>;
}

/**
 * Agent identification and client binding
 */
export interface AgentIdentity {
  /** Unique agent identifier (UUID) */
  id: string;

  /** Agent display name */
  name: string;

  /** MCP client ID or SDK client identifier */
  clientId: string;

  /** Agent version (semantic versioning) */
  version: string;

  /** Platform identifier (e.g., "cursor", "claude-desktop", "skillos-sdk") */
  platform: string;
}

/**
 * Reference to a parent delegation in the chain
 */
export interface DelegationReference {
  /** Parent passport JTI (JWT ID) */
  jti: string;

  /** Parent passport signature (for verification) */
  signature: string;

  /** Parent issuer (for chain validation) */
  issuer: string;
}

/**
 * JWT standard claims (subset we use)
 */
export interface JWTStandardClaims {
  /** Issuer - SkillOS organization ID */
  iss: string;

  /** Subject - human or service principal ID */
  sub: string;

  /** Audience - target service or resource */
  aud: string;

  /** Issued at (Unix timestamp) */
  iat: number;

  /** Expiration time (Unix timestamp) */
  exp: number;

  /** Not before (Unix timestamp) */
  nbf?: number;

  /** JWT ID - unique identifier for this passport */
  jti: string;
}

/**
 * Agent Passport custom claims
 * 
 * These extend the standard JWT claims with capability-specific data
 */
export interface PassportCustomClaims {
  /** Agent identification */
  agent: AgentIdentity;

  /** Human-readable task or purpose */
  purpose: string;

  /** Granted capabilities (domain.action format) */
  capabilities: Capability[];

  /** Authorized resource scopes */
  resources: ResourceScope[];

  /** Execution constraints */
  constraints: PassportConstraints;

  /** Immutable policy hash (SHA-256 of policy document) */
  policyVersion: string;

  /** Chain of parent delegations (empty for root) */
  delegationChain: DelegationReference[];

  /** Revocation epoch - passports issued before this are invalid */
  revocationEpoch?: number;

  /** Optional metadata for audit context */
  metadata?: {
    /** Issuer context (e.g., "web-ui", "api", "cli") */
    issuerContext?: string;

    /** IP address of delegation request */
    requestIp?: string;

    /** User agent string */
    userAgent?: string;

    /** Tags for filtering/search */
    tags?: string[];
  };
}

/**
 * Complete Agent Passport token claims
 */
export type PassportClaims = JWTStandardClaims & PassportCustomClaims & Record<string, unknown>;

/**
 * Signed Agent Passport (compact JWT string)
 * 
 * Format: {header}.{payload}.{signature}
 * Algorithm: EdDSA (Ed25519)
 * 
 * Example:
 * eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJvcmdfYWJjMTIzIiwic3ViIjoidXNlcl94eXo3ODkiLCJhZ2VudCI6e30sLi4ufQ.signature
 */
export type SignedPassport = string;

/**
 * Passport verification result
 */
export interface PassportVerificationResult {
  /** Verification succeeded */
  valid: boolean;

  /** Decoded claims (only present if valid) */
  claims?: PassportClaims;

  /** Verification failure reason */
  error?: PassportVerificationError;

  /** Additional context */
  metadata?: {
    /** Time taken for verification (ms) */
    verificationTimeMs: number;

    /** Revocation check performed */
    revocationChecked: boolean;

    /** Policy hash matched */
    policyVerified: boolean;
  };
}

/**
 * Verification error types
 */
export type PassportVerificationError =
  | 'INVALID_SIGNATURE'
  | 'EXPIRED'
  | 'NOT_YET_VALID'
  | 'REVOKED'
  | 'INVALID_AUDIENCE'
  | 'MALFORMED_TOKEN'
  | 'MISSING_REQUIRED_CLAIM'
  | 'DELEGATION_CHAIN_BROKEN'
  | 'CONSTRAINT_VIOLATION'
  | 'POLICY_HASH_MISMATCH'
  | 'UNKNOWN_ISSUER';

/**
 * Capability authorization check request
 */
export interface AuthorizationRequest {
  /** Signed passport token */
  passport: SignedPassport;

  /** Capability being requested */
  capability: Capability;

  /** Target resource */
  resource: ResourceScope;

  /** Human-readable intent description */
  intent: string;

  /** Optional context data (not used for authorization decision) */
  context?: Record<string, unknown>;
}

/**
 * Authorization decision response
 */
export interface AuthorizationResponse {
  /** Decision outcome */
  decision: AuthorizationDecision;

  /** Unique decision ID (for evidence linking) */
  decisionId: string;

  /** Passport JTI whose claims were evaluated, when the token decoded successfully. */
  passportJti?: string;

  /** True only when the policy decision row was committed successfully. */
  decisionRecorded?: boolean;

  /** Reason for decision */
  reason: string;

  /** Grant token (only for ALLOW decision) */
  grant?: ExecutionGrant;

  /** Approval request ID (only for REQUIRE_APPROVAL) */
  approvalRequestId?: string;

  /** Policy that governed this decision */
  policyReference: {
    hash: string;
    version: string;
    name: string;
  };

  /** Timestamp of decision */
  timestamp: string;
}

/**
 * Short-lived execution grant
 * 
 * Returned with ALLOW decisions. Must be presented to provider adapter.
 * Single-use or time-limited.
 */
export interface ExecutionGrant {
  /** Unique grant identifier */
  id: string;

  /** Grant type */
  type: 'SINGLE_USE' | 'TIME_LIMITED' | 'COUNT_LIMITED';

  /** Expiration timestamp (RFC 3339) */
  expiresAt: string;

  /** Remaining uses (for COUNT_LIMITED) */
  remainingUses?: number;

  /** Signature to prevent tampering */
  signature: string;
}

/**
 * Evidence receipt for an action recorded by a SkillOS execution path.
 * The Ed25519 signature protects the listed fields from modification relative
 * to the signing key; it does not independently prove the action occurred.
 */
export interface EvidenceReceipt {
  /** Database primary key */
  id: string;

  /** Unique receipt identifier (human-readable) */
  receiptId: string;

  /** Link to authorization decision */
  decisionId: string;

  /** Passport JTI used for authorization */
  passportJti: string;

  /** Policy hash at time of execution */
  policyHash: string;

  /** Capability executed */
  capability: Capability;

  /** Resource accessed */
  resource: ResourceScope;

  /** Provider/tool request fingerprint (SHA-256, no secrets) */
  requestFingerprint: string;

  /** HTTP method or action type */
  requestMethod?: string;

  /** Request path or endpoint */
  requestPath?: string;

  /** Model identifier (if AI model was involved) */
  modelId?: string;

  /** Model provider (if applicable) */
  modelProvider?: string;

  /** Model configuration hash (temperature, tokens, etc.) */
  modelConfigHash?: string;

  /** Result artifact reference (content hash, not content) */
  resultArtifactHash?: string;

  /** Size of result (bytes) */
  resultSize?: number;

  /** Human approval reference (if required) */
  approvalId?: string;

  /** Execution outcome */
  outcome: ExecutionOutcome;

  /** Outcome reason/description */
  outcomeReason?: string;

  /** Error code (if failed) */
  errorCode?: string;

  /** Cost incurred (if applicable) */
  cost?: MoneyAmount;

  /** Execution start timestamp */
  startedAt: string;

  /** Execution completion timestamp */
  completedAt: string;

  /** Duration in milliseconds */
  durationMs?: number;

  /** Receipt signature (Ed25519) */
  signature: string;

  /** Public identifier of the key used to sign the canonical receipt fields */
  signingKeyId: string;

  /** How the outcome entered the system; this is part of the signed payload. */
  recordSource: "LEGACY_UNCLASSIFIED" | "SERVER_SIDE_ADAPTER_ASSERTION" | "AUTHENTICATED_USER_ASSERTION";

  /** Account that submitted an authenticated user assertion, when applicable. */
  recordedByUserId?: string;

  /** Receipt creation timestamp */
  createdAt: string;
}

/**
 * Passport issuance request
 */
export interface IssuePassportRequest {
  /** Agent receiving the delegation */
  agent: Omit<AgentIdentity, 'id'>; // ID assigned by server

  /** Purpose of delegation */
  purpose: string;

  /** Capabilities to grant */
  capabilities: Capability[];

  /** Resource scopes */
  resources: ResourceScope[];

  /** Constraints */
  constraints: Omit<PassportConstraints, 'expiresAt'> & {
    /** Duration in seconds (server calculates expiresAt) */
    durationSeconds: number;
  };

  /** Optional policy bundle ID */
  policyBundleId?: string;

  /** Parent passport (if delegating) */
  parentPassport?: SignedPassport;

  /** Optional metadata */
  metadata?: PassportCustomClaims['metadata'];
}

/**
 * Passport revocation request
 */
export interface RevokePassportRequest {
  /** Passport JTI to revoke */
  jti: string;

  /** Reason for revocation */
  reason: string;

  /** Also revoke all child delegations */
  revokeChain?: boolean;
}
