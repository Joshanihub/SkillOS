/**
 * Policy Decision Engine
 * 
 * Evaluates authorization requests against passport capabilities and policy bundles
 * Returns explicit typed decisions: ALLOW | DENY | REQUIRE_APPROVAL | INCONCLUSIVE
 */

import { prisma } from '@/lib/prisma';
import { verifyPassport, hasCapability, isResourceInScope, requiresApproval } from './verify';
import { generateSecureId, sha256, signJWT } from './crypto';
import { isKillSwitchActive } from './kill-switch';
import type {
  AuthorizationRequest,
  AuthorizationResponse,
  AuthorizationDecision,
  ExecutionGrant,
  PassportClaims,
  SignedPassport,
} from './types';
import type { Ed25519KeyPair } from '@prisma/client';

/**
 * Policy evaluation context
 */
interface PolicyContext {
  /** IP address of the request */
  requestIp?: string;

  /** User agent string */
  userAgent?: string;

  /** Current time (for rate limit checks) */
  timestamp?: Date;

  /** Additional context data */
  metadata?: Record<string, unknown>;
}

/**
 * Authorize a capability execution request
 * 
 * Process:
 * 1. Verify passport signature and validity
 * 2. Check capability is granted
 * 3. Check resource is in scope
 * 4. Evaluate policy bundle constraints
 * 5. Check rate limits and spending limits
 * 6. Determine if approval required
 * 7. Generate execution grant or approval request
 * 8. Record decision in audit trail
 * 
 * @returns Authorization decision with grant or approval request
 */
export async function authorize(
  request: AuthorizationRequest,
  context: PolicyContext = {}
): Promise<AuthorizationResponse> {
  const startTime = Date.now();
  const now = context.timestamp || new Date();

  try {
    // Step 1: Verify passport
    const lookupPublicKey = async (keyId: string) => {
      const key = await prisma.ed25519KeyPair.findUnique({
        where: { keyId },
        select: { publicKey: true, isActive: true, expiresAt: true },
      });

      if (!key?.isActive) return null;
      if (key.expiresAt && key.expiresAt < now) return null;

      return key.publicKey;
    };

    const checkRevocation = async (jti: string, issuedAt: number) => {
      const passport = await prisma.agentPassport.findUnique({
        where: { jti },
        select: { isRevoked: true, revocationEpoch: true },
      });

      if (!passport) return false;
      if (passport.isRevoked) return true;
      if (passport.revocationEpoch && issuedAt < passport.revocationEpoch) return true;

      return false;
    };

    const verification = await verifyPassport(
      request.passport,
      { audience: 'skillos-platform', checkRevocation: true },
      lookupPublicKey,
      checkRevocation
    );

    if (!verification.valid) {
      return createDenialResponse(
        `Passport verification failed: ${verification.error}`,
        'PASSPORT_INVALID',
        request,
        null
      );
    }

    const claims = verification.claims!;

    // Step 1.5: Emergency Circuit-Breaker ("Kill Switch") Check
    const tenantId = (claims as any)?.orgId || (claims as any)?.tenantId;
    const killCheck = isKillSwitchActive({
      capability: request.capability,
      agentId: claims.sub,
      tenantId,
    });
    if (killCheck.blocked) {
      return createDenialResponse(
        `Emergency circuit breaker active: ${killCheck.matchingOrder?.reason || "Capability frozen by emergency order"}`,
        'EMERGENCY_KILL_SWITCH_ACTIVE',
        request,
        claims
      );
    }

    // Step 2: Check capability is granted
    if (!hasCapability(claims, request.capability)) {
      return createDenialResponse(
        `Capability '${request.capability}' not granted in passport`,
        'CAPABILITY_NOT_GRANTED',
        request,
        claims
      );
    }

    // Step 3: Check resource is in scope
    if (!isResourceInScope(claims, request.resource)) {
      return createDenialResponse(
        `Resource '${request.resource}' not in authorized scope`,
        'RESOURCE_OUT_OF_SCOPE',
        request,
        claims
      );
    }

    // Step 4: Load and evaluate policy bundle
    let policyBundle = null;
    if (claims.policyVersion && claims.policyVersion !== 'default') {
      policyBundle = await prisma.policyBundle.findUnique({
        where: { policyHash: claims.policyVersion },
      });
    }

    // Check explicit denials
    if (policyBundle?.deniedCapabilities.includes(request.capability)) {
      return createDenialResponse(
        `Capability '${request.capability}' explicitly denied by policy`,
        'CAPABILITY_DENIED_BY_POLICY',
        request,
        claims,
        policyBundle
      );
    }

    // Step 5: Check constraints (rate limits, spending limits, time windows)
    const constraintCheck = await evaluateConstraints(claims, request, context);
    if (!constraintCheck.allowed) {
      return createDenialResponse(
        constraintCheck.reason!,
        'CONSTRAINT_VIOLATION',
        request,
        claims,
        policyBundle
      );
    }

    // Step 6: Check if human approval required
    const needsApproval = requiresApproval(claims, request.capability) ||
      policyBundle?.requiresApproval.includes(request.capability);

    if (needsApproval) {
      return await createApprovalRequiredResponse(
        request,
        claims,
        policyBundle
      );
    }

    // Step 7: Grant execution permit
    return await createAllowResponse(
      request,
      claims,
      policyBundle
    );

  } catch (error) {
    console.error('[policy-authorize] Unexpected error:', error);

    // Return INCONCLUSIVE on unexpected errors (never fail open)
    return {
      decision: 'INCONCLUSIVE',
      decisionId: `dec_${generateSecureId()}`,
      reason: 'Authorization system error - defaulting to inconclusive',
      policyReference: {
        hash: 'error',
        version: 'error',
        name: 'Error State',
      },
      timestamp: new Date().toISOString(),
    };
  }
}

/**
 * Evaluate passport constraints
 */
async function evaluateConstraints(
  claims: PassportClaims,
  request: AuthorizationRequest,
  context: PolicyContext
): Promise<{ allowed: boolean; reason?: string }> {
  const now = context.timestamp || new Date();
  const constraints = claims.constraints;

  // Check IP restrictions
  if (constraints.allowedIpRanges && constraints.allowedIpRanges.length > 0) {
    if (!context.requestIp) {
      return { allowed: false, reason: 'IP address required but not provided' };
    }

    const ipAllowed = constraints.allowedIpRanges.some(range => {
      // Simplified check - full implementation would use CIDR matching
      return context.requestIp === range || range === '0.0.0.0/0';
    });

    if (!ipAllowed) {
      return { allowed: false, reason: 'Request IP not in allowed ranges' };
    }
  }

  // Check time windows
  if (constraints.allowedTimeWindows && constraints.allowedTimeWindows.length > 0) {
    const timeAllowed = constraints.allowedTimeWindows.some(window => {
      return isWithinTimeWindow(now, window, window.timezone);
    });

    if (!timeAllowed) {
      return { allowed: false, reason: 'Request outside allowed time windows' };
    }
  }

  // Check spending limit
  if (constraints.maxSpend) {
    const spent = await calculateSpentAmount(claims.jti, constraints.maxSpend.currency);
    const maxAmount = parseFloat(constraints.maxSpend.amount);

    if (spent >= maxAmount) {
      return {
        allowed: false,
        reason: `Spending limit exceeded: ${spent} >= ${maxAmount} ${constraints.maxSpend.currency}`,
      };
    }
  }

  // Check action limit
  if (constraints.maxActions !== undefined) {
    const actionCount = await countPassportActions(claims.jti);

    if (actionCount >= constraints.maxActions) {
      return {
        allowed: false,
        reason: `Action limit exceeded: ${actionCount} >= ${constraints.maxActions}`,
      };
    }
  }

  // Check rate limit
  if (constraints.rateLimit) {
    const recentActions = await countRecentActions(
      claims.jti,
      constraints.rateLimit.windowSeconds
    );

    if (recentActions >= constraints.rateLimit.actions) {
      return {
        allowed: false,
        reason: `Rate limit exceeded: ${recentActions} actions in ${constraints.rateLimit.windowSeconds}s window`,
      };
    }
  }

  return { allowed: true };
}

/**
 * Check if time is within allowed window
 */
function isWithinTimeWindow(
  now: Date,
  window: { startTime: string; endTime: string },
  timezone: string
): boolean {
  try {
    const timeStr = now.toLocaleTimeString('en-US', {
      timeZone: timezone,
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    });

    const [hours, minutes] = timeStr.split(':').map(Number);
    const currentMinutes = hours * 60 + minutes;

    const [startHours, startMinutes] = window.startTime.split(':').map(Number);
    const startTotalMinutes = startHours * 60 + startMinutes;

    const [endHours, endMinutes] = window.endTime.split(':').map(Number);
    const endTotalMinutes = endHours * 60 + endMinutes;

    // Handle overnight windows
    if (endTotalMinutes < startTotalMinutes) {
      return currentMinutes >= startTotalMinutes || currentMinutes <= endTotalMinutes;
    }

    return currentMinutes >= startTotalMinutes && currentMinutes <= endTotalMinutes;
  } catch {
    return true; // Fail open for time window errors
  }
}

/**
 * Calculate total spent amount for passport
 */
async function calculateSpentAmount(jti: string, currency: string): Promise<number> {
  const receipts = await prisma.evidenceReceipt.findMany({
    where: {
      passport: { jti },
      costCurrency: currency,
      outcome: 'COMPLETED',
    },
    select: { costAmount: true },
  });

  return receipts.reduce((sum, receipt) => {
    return sum + (receipt.costAmount ? parseFloat(receipt.costAmount) : 0);
  }, 0);
}

/**
 * Count total actions for passport
 */
async function countPassportActions(jti: string): Promise<number> {
  return prisma.evidenceReceipt.count({
    where: {
      passport: { jti },
      outcome: 'COMPLETED',
    },
  });
}

/**
 * Count recent actions within time window
 */
async function countRecentActions(jti: string, windowSeconds: number): Promise<number> {
  const since = new Date(Date.now() - windowSeconds * 1000);

  return prisma.evidenceReceipt.count({
    where: {
      passport: { jti },
      startedAt: { gte: since },
    },
  });
}

/**
 * Create DENY response
 */
function createDenialResponse(
  reason: string,
  code: string,
  request: AuthorizationRequest,
  claims: PassportClaims | null,
  policyBundle?: any
): AuthorizationResponse {
  const decisionId = `dec_${generateSecureId()}`;

  // Store decision (async, non-blocking)
  if (claims) {
    storePolicyDecision({
      decisionId,
      decision: 'DENY',
      reason,
      passportJti: claims.jti,
      capability: request.capability,
      resource: request.resource,
      intent: request.intent,
      context: request.context,
      policyBundleId: policyBundle?.id,
      policyHash: claims.policyVersion,
      policyVersion: policyBundle?.version || 'default',
    }).catch(err => {
      console.error('[policy-decision] Failed to store DENY decision:', err);
    });
  }

  return {
    decision: 'DENY',
    decisionId,
    reason,
    policyReference: {
      hash: claims?.policyVersion || 'none',
      version: policyBundle?.version || 'default',
      name: policyBundle?.name || 'Default Policy',
    },
    timestamp: new Date().toISOString(),
  };
}

/**
 * Create REQUIRE_APPROVAL response
 */
async function createApprovalRequiredResponse(
  request: AuthorizationRequest,
  claims: PassportClaims,
  policyBundle: any
): Promise<AuthorizationResponse> {
  const decisionId = `dec_${generateSecureId()}`;

  // Create approval request
  const approvalRequest = await prisma.approvalRequest.create({
    data: {
      idempotencyKey: `approval_${decisionId}`,
      sessionId: `session_${generateSecureId()}`,
      userId: claims.sub,
      deploymentId: claims.agent.id,
      action: request.capability,
      description: request.intent,
      details: {
        capability: request.capability,
        resource: request.resource,
        intent: request.intent,
        agentId: claims.agent.id,
        agentName: claims.agent.name,
        passportJti: claims.jti,
      },
      status: 'pending',
      expiresAt: new Date(Date.now() + 3600 * 1000), // 1 hour
    },
  });

  // Store decision
  await storePolicyDecision({
    decisionId,
    decision: 'REQUIRE_APPROVAL',
    reason: 'Human approval required by policy',
    passportJti: claims.jti,
    capability: request.capability,
    resource: request.resource,
    intent: request.intent,
    context: request.context,
    policyBundleId: policyBundle?.id,
    policyHash: claims.policyVersion,
    policyVersion: policyBundle?.version || 'default',
    approvalRequestId: approvalRequest.id,
  });

  return {
    decision: 'REQUIRE_APPROVAL',
    decisionId,
    reason: 'Human approval required by policy',
    approvalRequestId: approvalRequest.id,
    policyReference: {
      hash: claims.policyVersion,
      version: policyBundle?.version || 'default',
      name: policyBundle?.name || 'Default Policy',
    },
    timestamp: new Date().toISOString(),
  };
}

/**
 * Create ALLOW response with execution grant
 */
async function createAllowResponse(
  request: AuthorizationRequest,
  claims: PassportClaims,
  policyBundle: any
): Promise<AuthorizationResponse> {
  const decisionId = `dec_${generateSecureId()}`;
  const grantId = `grant_${generateSecureId()}`;

  // Generate execution grant (single-use, 5 minute expiry)
  const grant: ExecutionGrant = {
    id: grantId,
    type: 'SINGLE_USE',
    expiresAt: new Date(Date.now() + 300 * 1000).toISOString(), // 5 minutes
    signature: '', // Will be set below
  };

  // Sign grant
  const grantKey = await prisma.ed25519KeyPair.findFirst({
    where: {
      purpose: 'passport_signing',
      isActive: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  if (grantKey) {
    const grantData = `${grantId}:${grant.type}:${grant.expiresAt}`;
    grant.signature = await sha256(grantData + grantKey.keyId);
  }

  // Store decision with grant
  await storePolicyDecision({
    decisionId,
    decision: 'ALLOW',
    reason: 'Authorized by passport and policy',
    passportJti: claims.jti,
    capability: request.capability,
    resource: request.resource,
    intent: request.intent,
    context: request.context,
    policyBundleId: policyBundle?.id,
    policyHash: claims.policyVersion,
    policyVersion: policyBundle?.version || 'default',
    grantId,
    grantType: grant.type,
    grantExpiresAt: new Date(grant.expiresAt),
    grantSignature: grant.signature,
  });

  return {
    decision: 'ALLOW',
    decisionId,
    reason: 'Authorized by passport and policy',
    grant,
    policyReference: {
      hash: claims.policyVersion,
      version: policyBundle?.version || 'default',
      name: policyBundle?.name || 'Default Policy',
    },
    timestamp: new Date().toISOString(),
  };
}

/**
 * Store policy decision in database
 */
async function storePolicyDecision(data: {
  decisionId: string;
  decision: AuthorizationDecision;
  reason: string;
  passportJti: string;
  capability: string;
  resource: string;
  intent: string;
  context?: Record<string, unknown>;
  policyBundleId?: string;
  policyHash: string;
  policyVersion: string;
  grantId?: string;
  grantType?: string;
  grantExpiresAt?: Date;
  grantSignature?: string;
  approvalRequestId?: string;
}): Promise<void> {
  const passport = await prisma.agentPassport.findUnique({
    where: { jti: data.passportJti },
    select: { id: true },
  });

  if (!passport) {
    throw new Error('Passport not found for decision storage');
  }

  await prisma.policyDecision.create({
    data: {
      decisionId: data.decisionId,
      passportId: passport.id,
      capability: data.capability,
      resource: data.resource,
      intent: data.intent,
      context: (data.context || {}) as any, // Prisma InputJsonValue compatibility
      decision: data.decision,
      reason: data.reason,
      policyBundleId: data.policyBundleId,
      policyHash: data.policyHash,
      policyVersion: data.policyVersion,
      grantId: data.grantId,
      grantType: data.grantType,
      grantExpiresAt: data.grantExpiresAt,
      grantSignature: data.grantSignature,
      approvalRequestId: data.approvalRequestId,
    },
  });
}
