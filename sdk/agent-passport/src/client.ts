/**
 * @skillos/agent-passport — AgentPassportClient
 *
 * Programmatic client for issuing passports, evaluating capability decisions,
 * and generating verifiable evidence receipts.
 */

import { randomUUID } from 'node:crypto';
import {
  generateEd25519KeyPair,
  signJwt,
  signRaw,
  sha256Hex,
  canonicalJson,
} from './crypto.js';
import {
  verifyPassportLocally,
  evaluateDecisionLocally,
  checkMonotonicAttenuation,
} from './verifier.js';
import {
  cosignPassport,
  ThresholdQuorumBuilder,
  normalizeKeyToHex,
  type QuorumRequirement,
} from './threshold-cosigner.js';
import {
  BlsThresholdQuorumBuilder,
  type BlsQuorumRequirement,
} from './bls-cosigner.js';
import {
  BlsDkgQuorumBuilder,
} from './bls-dkg-threshold.js';
import {
  PedersenDkgQuorumBuilder,
  runPedersenDkgCeremony,
  type PedersenDkgResult,
} from './bls-pedersen-dkg.js';
import {
  refreshSwarmEpoch,
  reshareSwarmCommittee,
  type EpochRefreshResult,
  type CommitteeReshareResult,
} from './bls-pss-resharing.js';
import type {
  ClientConfig,
  IssuePassportParams,
  PassportClaims,
  DecisionRequest,
  DecisionResponse,
  EvidenceReceipt,
  Capability,
  ResourceScope,
  ExecutionOutcome,
  MoneyAmount,
} from './types.js';

import type { KeySigner } from './hardware-signer.js';
import { SoftwareMemorySigner } from './hardware-signer.js';

export class AgentPassportClient {
  private apiUrl?: string;
  private apiKey?: string;
  private defaultIssuer: string;
  private defaultAudience: string;
  private customSigner?: KeySigner;
  private signingKey?: {
    privateKey: Uint8Array | string;
    publicKey: Uint8Array | string;
    keyId: string;
  };

  constructor(config: ClientConfig = {}) {
    this.apiUrl = config.apiUrl?.replace(/\/$/, '');
    this.apiKey = config.apiKey;
    this.defaultIssuer = config.defaultIssuer ?? 'skillos:org:local';
    this.defaultAudience = config.defaultAudience ?? 'skillos-platform';
    this.signingKey = config.signingKey;
    this.customSigner = config.signer;
  }

  /**
   * Returns active KeySigner (hardware TPM/PKCS#11 or software memory).
   */
  public getSigner(): KeySigner {
    if (this.customSigner) {
      return this.customSigner;
    }
    const key = this.ensureSigningKey();
    return new SoftwareMemorySigner({
      privateKey: key.privateKey as Uint8Array,
      publicKey: key.publicKey as Uint8Array,
      keyId: key.keyId,
      createdAt: new Date(),
    });
  }

  /**
   * Returns or initializes the local signing keypair.
   */
  public ensureSigningKey(): {
    privateKey: Uint8Array | string;
    publicKey: Uint8Array | string;
    keyId: string;
  } {
    if (!this.signingKey) {
      const generated = generateEd25519KeyPair();
      this.signingKey = {
        privateKey: generated.privateKey,
        publicKey: generated.publicKey,
        keyId: generated.keyId,
      };
    }
    return this.signingKey;
  }

  /**
   * Issues an Agent Passport.
   * If apiUrl is configured, can request from server; otherwise issues deterministically offline.
   */
  public async issuePassport(params: IssuePassportParams): Promise<{
    token: string;
    claims: PassportClaims;
    jti: string;
    keyId: string;
    expiresAt: string;
  }> {
    let parentClaims: PassportClaims | undefined;

    // If delegating from parent, verify parent first
    if (params.parentPassport) {
      const parentVerification = await verifyPassportLocally(params.parentPassport, {
        thresholdSignatures: params.parentThresholdSignatures,
      });
      if (!parentVerification.valid || !parentVerification.claims) {
        throw new Error(`Invalid parent passport: ${parentVerification.reason}`);
      }
      parentClaims = parentVerification.claims;
    }

    const now = Math.floor(Date.now() / 1000);
    const durationSeconds = params.constraints?.durationSeconds ?? 3600;
    const expiresAtSeconds = params.constraints?.expiresAt
      ? Math.floor(new Date(params.constraints.expiresAt).getTime() / 1000)
      : now + durationSeconds;

    const jti = `pass_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const key = this.ensureSigningKey();

    const agentId = params.agent.id ?? `agent_${randomUUID().replace(/-/g, '').slice(0, 12)}`;

    const claims: PassportClaims = {
      iss: params.issuer ?? parentClaims?.iss ?? this.defaultIssuer,
      sub: params.subject ?? parentClaims?.sub ?? `usr_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      aud: params.audience ?? parentClaims?.aud ?? this.defaultAudience,
      iat: now,
      nbf: now,
      exp: expiresAtSeconds,
      jti,
      agent: {
        id: agentId,
        name: params.agent.name,
        clientId: params.agent.clientId,
        version: params.agent.version,
        platform: params.agent.platform,
      },
      purpose: params.purpose,
      capabilities: params.capabilities,
      resources: params.resources,
      constraints: {
        expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
        maxSpend: params.constraints?.maxSpend,
        maxActions: params.constraints?.maxActions,
        humanApprovalRequired: params.constraints?.humanApprovalRequired,
        rateLimit: params.constraints?.rateLimit,
        allowedIpRanges: params.constraints?.allowedIpRanges,
        allowedTimeWindows: params.constraints?.allowedTimeWindows,
        thresholdApproval: params.constraints?.thresholdApproval
          ? {
              threshold: params.constraints.thresholdApproval.threshold,
              scheme: params.constraints.thresholdApproval.scheme,
              approverPublicKeys: params.constraints.thresholdApproval.approverPublicKeys.map((pk) =>
                normalizeKeyToHex(pk)
              ),
            }
          : undefined,
      },
      policyVersion: params.policyVersion ?? parentClaims?.policyVersion ?? sha256Hex({ default: 'policy:v1' }),
      delegationChain: parentClaims
        ? [
            ...parentClaims.delegationChain,
            {
              jti: parentClaims.jti,
              signature: params.parentPassport!.split('.')[2],
              issuer: parentClaims.iss,
            },
          ]
        : [],
      parentPassportJti: parentClaims?.jti,
      statusListIndex: params.statusListIndex,
      revocationWitness: params.revocationWitness,
      thresholdSignatures: params.thresholdSignatures,
      blsAggregateSignature: params.blsAggregateSignature,
      groupThresholdEnvelope: params.groupThresholdEnvelope,
    };

    // If delegating, enforce monotonic attenuation
    if (parentClaims) {
      const attenuation = checkMonotonicAttenuation(claims, parentClaims);
      if (!attenuation.valid) {
        throw new Error(`Monotonic scope reduction violated: ${attenuation.reason}`);
      }
    }

    const token = signJwt(claims as unknown as Record<string, unknown>, key.privateKey, key.keyId);

    return {
      token,
      claims,
      jti,
      keyId: key.keyId,
      expiresAt: claims.constraints.expiresAt,
    };
  }

  /**
   * Evaluates an authorization decision for an agent action.
   */
  public async authorize(request: DecisionRequest): Promise<DecisionResponse> {
    const verification = await verifyPassportLocally(request.passport, {
      publicKey: this.signingKey?.publicKey,
    });

    if (!verification.valid || !verification.claims) {
      return {
        decision: 'DENY',
        decisionId: `dec_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
        passportJti: 'unknown',
        policyVersion: 'none',
        reason: `Passport verification failed: ${verification.reason}`,
        evaluatedAt: new Date().toISOString(),
      };
    }

    const claims = verification.claims;
    const { decision, reason } = evaluateDecisionLocally(
      claims,
      request.action,
      request.resource,
      request.intent
    );

    const decisionId = `dec_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

    return {
      decision,
      decisionId,
      passportJti: claims.jti,
      policyVersion: claims.policyVersion,
      reason,
      grantToken: decision === 'ALLOW' ? `grant_${randomUUID().replace(/-/g, '')}` : undefined,
      requiredApprovals:
        decision === 'REQUIRE_APPROVAL'
          ? (claims.constraints.humanApprovalRequired ?? [request.action])
          : undefined,
      evaluatedAt: new Date().toISOString(),
    };
  }

  /**
   * Generates a signed Evidence Receipt for an executed operation.
   */
  public generateReceipt(params: {
    decisionId: string;
    passportJti: string;
    capability: Capability;
    resource: ResourceScope;
    intent: string;
    decision: 'ALLOW' | 'DENY' | 'REQUIRE_APPROVAL' | 'INCONCLUSIVE';
    outcome: ExecutionOutcome;
    requestData: unknown;
    responseData: unknown;
    startedAt: string;
    completedAt?: string;
    cost?: MoneyAmount;
  }): EvidenceReceipt {
    const key = this.ensureSigningKey();
    const completedAt = params.completedAt ?? new Date().toISOString();
    const durationMs = Math.max(
      0,
      new Date(completedAt).getTime() - new Date(params.startedAt).getTime()
    );

    const requestDigest = sha256Hex(params.requestData);
    const responseDigest = sha256Hex(params.responseData);

    const receiptBody = {
      receiptId: `rcpt_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
      specVersion: '1.0' as const,
      decisionId: params.decisionId,
      passportJti: params.passportJti,
      capability: params.capability,
      resource: params.resource,
      intent: params.intent,
      decision: params.decision,
      outcome: params.outcome,
      requestDigest,
      responseDigest,
      startedAt: params.startedAt,
      completedAt,
      durationMs,
      cost: params.cost,
    };

    const signature = signRaw(canonicalJson(receiptBody), key.privateKey);
    const signerPublicKey = typeof key.publicKey === 'string'
      ? key.publicKey
      : Buffer.from(key.publicKey).toString('hex');

    return {
      ...receiptBody,
      signerPublicKey,
      signature,
    };
  }

  /**
   * Co-signs an existing passport token using the client's configured signer.
   */
  public async cosignPassport(token: string) {
    const signer = this.getSigner();
    return cosignPassport(token, signer);
  }

  /**
   * Creates a ThresholdQuorumBuilder for accumulating approvals on a token.
   */
  public createQuorumBuilder(
    token: string,
    requirement: QuorumRequirement
  ): ThresholdQuorumBuilder {
    return new ThresholdQuorumBuilder(token, requirement);
  }

  /**
   * Creates a BlsThresholdQuorumBuilder for accumulating BLS signatures into a constant 48-byte aggregate.
   */
  public createBlsQuorumBuilder(
    token: string,
    requirement: BlsQuorumRequirement
  ): BlsThresholdQuorumBuilder {
    return new BlsThresholdQuorumBuilder(token, requirement);
  }

  /**
   * Creates a BlsDkgQuorumBuilder for accumulating threshold shares into a constant 48-byte group signature.
   * Uses Feldman VSS (dealer-based).
   */
  public createDkgQuorumBuilder(
    token: string,
    threshold: number,
    groupPublicKeyHex: string
  ): BlsDkgQuorumBuilder {
    return new BlsDkgQuorumBuilder(token, threshold, groupPublicKeyHex);
  }

  /**
   * Creates a PedersenDkgQuorumBuilder for dealerless Pedersen DKG group signatures.
   * No trusted dealer — no single participant ever holds the master group secret key.
   */
  public createPedersenDkgQuorumBuilder(
    token: string,
    threshold: number,
    groupPublicKeyHex: string
  ): PedersenDkgQuorumBuilder {
    return new PedersenDkgQuorumBuilder(token, threshold, groupPublicKeyHex);
  }

  /**
   * Runs a complete simulated dealerless Pedersen DKG ceremony for n participants (t-of-n).
   * Each participant generates their own polynomial; no coordinator ever holds the master secret.
   */
  public static runPedersenDkgCeremony(
    threshold: number,
    totalParticipants: number
  ): PedersenDkgResult {
    return runPedersenDkgCeremony(threshold, totalParticipants);
  }

  /**
   * Performs an in-place Proactive Secret Sharing (PSS) epoch refresh.
   * Samples zero-constant renewal polynomials to rotate shares while preserving PK_group.
   */
  public static refreshSwarmEpoch(
    currentShares: Array<{ participantIndex: number; secretShareHex: string; groupPublicKeyHex?: string }>,
    threshold: number,
    totalParticipants: number,
    currentEpoch = 1
  ): EpochRefreshResult {
    return refreshSwarmEpoch(currentShares, threshold, totalParticipants, currentEpoch);
  }

  /**
   * Dynamically reshares a threshold swarm from (t, n) to (t', n') without mutating PK_group.
   */
  public static reshareSwarmCommittee(
    oldShares: Array<{ participantIndex: number; secretShareHex: string; groupPublicKeyHex?: string }>,
    oldThreshold: number,
    newThreshold: number,
    newTotalParticipants: number,
    currentEpoch = 1
  ): CommitteeReshareResult {
    return reshareSwarmCommittee(oldShares, oldThreshold, newThreshold, newTotalParticipants, currentEpoch);
  }
}
