/**
 * @skillos/agent-passport — Local Offline Verifier
 *
 * Implements deterministic offline verification of Agent Passports,
 * capability scopes, monotonic attenuation, and evidence receipts.
 */

import {
  decodeJwt,
  verifyJwtSignature,
  verifyRaw,
  sha256Hex,
  canonicalJson,
} from './crypto.js';
import type {
  PassportClaims,
  VerificationOptions,
  VerificationResult,
  Capability,
  ResourceScope,
  AuthorizationDecision,
  EvidenceReceipt,
} from './types.js';

/**
 * Checks if a requested capability matches a granted capability pattern.
 * Supports exact match and prefix wildcard (e.g. "repository.*" matches "repository.read")
 */
export function matchesCapability(granted: Capability, requested: Capability): boolean {
  if (granted === '*' || granted === requested) return true;
  if (granted.endsWith('.*')) {
    const prefix = granted.slice(0, -1);
    return requested.startsWith(prefix);
  }
  return false;
}

/**
 * Checks if a requested resource matches a granted resource scope pattern.
 * Supports exact match and prefix wildcard (e.g. "repository:acme/*" matches "repository:acme/docs")
 */
export function matchesResource(granted: ResourceScope, requested: ResourceScope): boolean {
  if (granted === '*' || granted === requested) return true;
  if (granted.endsWith('/*') || granted.endsWith(':*')) {
    const prefix = granted.slice(0, -1);
    return requested.startsWith(prefix);
  }
  return false;
}

/**
 * Validates that a delegated child passport is a strict subset of its parent (Monotonic Attenuation).
 */
export function checkMonotonicAttenuation(
  childClaims: PassportClaims,
  parentClaims: PassportClaims
): { valid: boolean; reason?: string } {
  // 1. Child expiration must not exceed parent expiration
  if (childClaims.exp > parentClaims.exp) {
    return {
      valid: false,
      reason: `Delegated passport expiration (${childClaims.exp}) exceeds parent expiration (${parentClaims.exp})`,
    };
  }

  // 2. Child capabilities must be a subset of parent capabilities
  for (const childCap of childClaims.capabilities) {
    const coveredByParent = parentClaims.capabilities.some((parentCap) =>
      matchesCapability(parentCap, childCap)
    );
    if (!coveredByParent) {
      return {
        valid: false,
        reason: `Delegated capability '${childCap}' is not permitted by parent passport capabilities: [${parentClaims.capabilities.join(', ')}]`,
      };
    }
  }

  // 3. Child resources must be a subset of parent resources
  for (const childRes of childClaims.resources) {
    const coveredByParent = parentClaims.resources.some((parentRes) =>
      matchesResource(parentRes, childRes)
    );
    if (!coveredByParent) {
      return {
        valid: false,
        reason: `Delegated resource scope '${childRes}' is not permitted by parent passport resources: [${parentClaims.resources.join(', ')}]`,
      };
    }
  }

  // 4. Child cannot remove required human approval gates
  const parentApprovals = parentClaims.constraints.humanApprovalRequired ?? [];
  const childApprovals = new Set(childClaims.constraints.humanApprovalRequired ?? []);
  for (const requiredApproval of parentApprovals) {
    if (!childApprovals.has(requiredApproval)) {
      return {
        valid: false,
        reason: `Parent passport requires human approval for '${requiredApproval}', which cannot be omitted in child delegation`,
      };
    }
  }

  return { valid: true };
}

/**
 * Evaluates authorization locally based on passport claims.
 * Returns strictly quad-state: ALLOW, DENY, REQUIRE_APPROVAL, or INCONCLUSIVE.
 */
export function evaluateDecisionLocally(
  claims: PassportClaims,
  action: Capability,
  resource: ResourceScope,
  _intent: string
): { decision: AuthorizationDecision; reason?: string } {
  // Check expiration
  const now = Math.floor(Date.now() / 1000);
  if (now > claims.exp) {
    return { decision: 'DENY', reason: `Passport expired at ${new Date(claims.exp * 1000).toISOString()}` };
  }

  if (claims.nbf && now < claims.nbf) {
    return { decision: 'DENY', reason: `Passport is not valid before ${new Date(claims.nbf * 1000).toISOString()}` };
  }

  // Check capability
  const hasCap = claims.capabilities.some((c) => matchesCapability(c, action));
  if (!hasCap) {
    return {
      decision: 'DENY',
      reason: `Action '${action}' is not granted by passport capabilities: [${claims.capabilities.join(', ')}]`,
    };
  }

  // Check resource
  const hasRes = claims.resources.some((r) => matchesResource(r, resource));
  if (!hasRes) {
    return {
      decision: 'DENY',
      reason: `Resource '${resource}' is not covered by authorized resources: [${claims.resources.join(', ')}]`,
    };
  }

  // Check human approval gate
  const approvals = claims.constraints.humanApprovalRequired ?? [];
  const requiresApproval = approvals.some((a) => matchesCapability(a, action));
  if (requiresApproval) {
    return {
      decision: 'REQUIRE_APPROVAL',
      reason: `Action '${action}' requires explicit human confirmation per passport constraints`,
    };
  }

  return { decision: 'ALLOW', reason: 'Action and resource authorized by active passport' };
}

/**
 * Deterministically verifies an Agent Passport locally.
 */
export async function verifyPassportLocally(
  token: string,
  options: VerificationOptions = {}
): Promise<VerificationResult> {
  try {
    const { header, payload } = decodeJwt<PassportClaims>(token);

    if (header.alg !== 'EdDSA') {
      return { valid: false, reason: `Unsupported algorithm '${header.alg}', expected 'EdDSA'` };
    }

    // Verify signature if public key provided
    if (options.publicKey) {
      const signatureValid = verifyJwtSignature(token, options.publicKey);
      if (!signatureValid) {
        return { valid: false, reason: 'Invalid Ed25519 signature on passport token' };
      }
    }

    const now = options.now ?? Math.floor(Date.now() / 1000);
    const tolerance = options.toleranceSeconds ?? 60;

    // Check expiration
    if (now > payload.exp + tolerance) {
      return {
        valid: false,
        reason: `Passport expired at ${new Date(payload.exp * 1000).toISOString()} (current: ${new Date(now * 1000).toISOString()})`,
        claims: payload,
      };
    }

    // Check not before
    if (payload.nbf && now < payload.nbf - tolerance) {
      return {
        valid: false,
        reason: `Passport not active before ${new Date(payload.nbf * 1000).toISOString()}`,
        claims: payload,
      };
    }

    // Check audience
    if (options.expectedAudience && payload.aud !== options.expectedAudience) {
      return {
        valid: false,
        reason: `Audience mismatch: expected '${options.expectedAudience}', got '${payload.aud}'`,
        claims: payload,
      };
    }

    // Validate essential passport fields
    if (!payload.agent || !payload.capabilities || !payload.resources || !payload.constraints) {
      return {
        valid: false,
        reason: 'Malformed passport claims: missing agent, capabilities, resources, or constraints',
        claims: payload,
      };
    }

    return { valid: true, claims: payload };
  } catch (err) {
    return {
      valid: false,
      reason: `Passport parsing failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Deterministically verifies an Evidence Receipt offline.
 */
export async function verifyEvidence(
  receipt: EvidenceReceipt,
  options: { publicKey?: Uint8Array | string; checkRevocation?: boolean } = {}
): Promise<boolean> {
  if (!receipt || receipt.specVersion !== '1.0' || !receipt.signature) {
    return false;
  }

  const { signature, signerPublicKey, ...body } = receipt;
  const canonicalBody = canonicalJson(body);

  const keyToUse = options.publicKey ?? signerPublicKey;
  if (!keyToUse) {
    return false;
  }

  return verifyRaw(canonicalBody, signature, keyToUse);
}
