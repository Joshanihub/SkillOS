/**
 * Agent Passport Verification
 * 
 * Local, deterministic verification of passport tokens
 * No network dependencies for offline verification
 */

import { verifyJWT, extractKeyId, constantTimeEqual } from './crypto';
import type {
  SignedPassport,
  PassportClaims,
  PassportVerificationResult,
  PassportVerificationError,
  PassportConstraints,
  AuthorizationRequest,
} from './types';

/**
 * Verification configuration
 */
export interface VerificationConfig {
  /** Expected audience (prevents confused deputy) */
  audience: string;
  
  /** Current timestamp (for testing with frozen time) */
  now?: Date;
  
  /** Clock skew tolerance in seconds (default: 30) */
  clockSkewSeconds?: number;
  
  /** Check revocation epoch (requires database) */
  checkRevocation?: boolean;
  
  /** Verify policy hash matches expected */
  expectedPolicyHash?: string;
  
  /** Maximum delegation depth allowed */
  maxDelegationDepth?: number;
}

/**
 * Public key lookup function
 * 
 * Implementations should:
 * 1. Query database by keyId
 * 2. Check key is active and not expired
 * 3. Return public key bytes or null
 */
export type PublicKeyLookup = (keyId: string) => Promise<Uint8Array | null>;

/**
 * Revocation check function
 * 
 * Implementations should:
 * 1. Query AgentPassport table by JTI
 * 2. Check isRevoked flag
 * 3. Check revocationEpoch if present
 * 4. Return revoked status
 */
export type RevocationCheck = (jti: string, issuedAt: number) => Promise<boolean>;

/**
 * Verify an Agent Passport token
 * 
 * Performs:
 * 1. Signature verification (Ed25519)
 * 2. Timestamp checks (nbf, exp) with clock skew tolerance
 * 3. Audience binding (prevents confused deputy)
 * 4. Revocation check (optional, requires database)
 * 5. Constraint validation
 * 6. Policy hash verification (optional)
 * 
 * Returns verification result with claims if valid
 */
export async function verifyPassport(
  token: SignedPassport,
  config: VerificationConfig,
  lookupPublicKey: PublicKeyLookup,
  checkRevocation?: RevocationCheck
): Promise<PassportVerificationResult> {
  const startTime = Date.now();
  
  try {
    // Extract key ID
    const keyId = extractKeyId(token);
    if (!keyId) {
      return {
        valid: false,
        error: 'MALFORMED_TOKEN',
        metadata: {
          verificationTimeMs: Date.now() - startTime,
          revocationChecked: false,
          policyVerified: false,
        },
      };
    }
    
    // Lookup public key
    const publicKey = await lookupPublicKey(keyId);
    if (!publicKey) {
      return {
        valid: false,
        error: 'UNKNOWN_ISSUER',
        metadata: {
          verificationTimeMs: Date.now() - startTime,
          revocationChecked: false,
          policyVerified: false,
        },
      };
    }
    
    // Verify signature and decode
    const decoded = await verifyJWT<PassportClaims>(token, publicKey);
    if (!decoded) {
      return {
        valid: false,
        error: 'INVALID_SIGNATURE',
        metadata: {
          verificationTimeMs: Date.now() - startTime,
          revocationChecked: false,
          policyVerified: false,
        },
      };
    }
    
    const claims = decoded.payload;
    
    // Check required claims
    if (!claims.iss || !claims.sub || !claims.aud || !claims.iat || !claims.exp || !claims.jti) {
      return {
        valid: false,
        error: 'MISSING_REQUIRED_CLAIM',
        metadata: {
          verificationTimeMs: Date.now() - startTime,
          revocationChecked: false,
          policyVerified: false,
        },
      };
    }
    
    // Check audience (prevents confused deputy attacks)
    if (claims.aud !== config.audience) {
      return {
        valid: false,
        error: 'INVALID_AUDIENCE',
        metadata: {
          verificationTimeMs: Date.now() - startTime,
          revocationChecked: false,
          policyVerified: false,
        },
      };
    }
    
    // Check timestamps with clock skew tolerance
    const now = config.now || new Date();
    const nowUnix = Math.floor(now.getTime() / 1000);
    const clockSkew = config.clockSkewSeconds ?? 30;
    
    // Not before check
    if (claims.nbf && claims.nbf > nowUnix + clockSkew) {
      return {
        valid: false,
        error: 'NOT_YET_VALID',
        metadata: {
          verificationTimeMs: Date.now() - startTime,
          revocationChecked: false,
          policyVerified: false,
        },
      };
    }
    
    // Expiration check
    if (claims.exp < nowUnix - clockSkew) {
      return {
        valid: false,
        error: 'EXPIRED',
        metadata: {
          verificationTimeMs: Date.now() - startTime,
          revocationChecked: false,
          policyVerified: false,
        },
      };
    }
    
    // Revocation check (optional)
    let revocationChecked = false;
    if (config.checkRevocation && checkRevocation) {
      const isRevoked = await checkRevocation(claims.jti, claims.iat);
      revocationChecked = true;
      
      if (isRevoked) {
        return {
          valid: false,
          error: 'REVOKED',
          metadata: {
            verificationTimeMs: Date.now() - startTime,
            revocationChecked,
            policyVerified: false,
          },
        };
      }
    }
    
    // Policy hash check (optional)
    let policyVerified = false;
    if (config.expectedPolicyHash) {
      policyVerified = constantTimeEqual(
        claims.policyVersion,
        config.expectedPolicyHash
      );
      
      if (!policyVerified) {
        return {
          valid: false,
          error: 'POLICY_HASH_MISMATCH',
          metadata: {
            verificationTimeMs: Date.now() - startTime,
            revocationChecked,
            policyVerified: false,
          },
        };
      }
    }
    
    // Delegation depth check
    if (config.maxDelegationDepth !== undefined) {
      const depth = claims.delegationChain.length;
      if (depth > config.maxDelegationDepth) {
        return {
          valid: false,
          error: 'DELEGATION_CHAIN_BROKEN',
          metadata: {
            verificationTimeMs: Date.now() - startTime,
            revocationChecked,
            policyVerified,
          },
        };
      }
    }
    
    // Constraint validation
    const constraintError = validateConstraints(claims.constraints, now);
    if (constraintError) {
      return {
        valid: false,
        error: constraintError,
        metadata: {
          verificationTimeMs: Date.now() - startTime,
          revocationChecked,
          policyVerified,
        },
      };
    }
    
    // All checks passed
    return {
      valid: true,
      claims,
      metadata: {
        verificationTimeMs: Date.now() - startTime,
        revocationChecked,
        policyVerified,
      },
    };
    
  } catch (error) {
    console.error('[passport-verify] Unexpected error:', error);
    return {
      valid: false,
      error: 'MALFORMED_TOKEN',
      metadata: {
        verificationTimeMs: Date.now() - startTime,
        revocationChecked: false,
        policyVerified: false,
      },
    };
  }
}

/**
 * Validate passport constraints
 */
function validateConstraints(
  constraints: PassportConstraints,
  now: Date
): PassportVerificationError | null {
  // Check expiration (already checked in main verify, but double-check)
  const expiresAt = new Date(constraints.expiresAt);
  if (expiresAt <= now) {
    return 'EXPIRED';
  }
  
  // Check time windows if present
  if (constraints.allowedTimeWindows && constraints.allowedTimeWindows.length > 0) {
    const isInWindow = constraints.allowedTimeWindows.some(window => {
      return isWithinTimeWindow(now, window, window.timezone);
    });
    
    if (!isInWindow) {
      return 'CONSTRAINT_VIOLATION';
    }
  }
  
  // Other constraints (IP ranges, rate limits) are checked at execution time
  // Not during initial verification
  
  return null;
}

/**
 * Check if current time is within allowed window
 */
function isWithinTimeWindow(
  now: Date,
  window: { startTime: string; endTime: string },
  timezone: string
): boolean {
  try {
    // Convert to target timezone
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
    
    // Handle overnight windows (e.g., 22:00 - 06:00)
    if (endTotalMinutes < startTotalMinutes) {
      return currentMinutes >= startTotalMinutes || currentMinutes <= endTotalMinutes;
    }
    
    return currentMinutes >= startTotalMinutes && currentMinutes <= endTotalMinutes;
  } catch {
    // If timezone parsing fails, allow access (fail open for time windows)
    return true;
  }
}

/**
 * Check if capability is allowed by passport
 */
export function hasCapability(
  claims: PassportClaims,
  capability: string
): boolean {
  return claims.capabilities.includes(capability);
}

/**
 * Check if resource is in scope
 * 
 * Supports wildcard matching:
 * - "project:*" matches "project:campaign-42"
 * - "repository:owner/*" matches "repository:owner/any-repo"
 */
export function isResourceInScope(
  claims: PassportClaims,
  resource: string
): boolean {
  return claims.resources.some(scope => {
    if (scope === resource) return true;
    if (scope.endsWith('/*')) {
      const prefix = scope.slice(0, -2);
      return resource.startsWith(prefix + '/');
    }
    if (scope.endsWith(':*')) {
      const prefix = scope.slice(0, -1);
      return resource.startsWith(prefix);
    }
    return false;
  });
}

/**
 * Check if action requires human approval
 */
export function requiresApproval(
  claims: PassportClaims,
  capability: string
): boolean {
  const approvalList = claims.constraints.humanApprovalRequired || [];
  return approvalList.includes(capability);
}

/**
 * Quick validation for authorization requests
 * 
 * Checks if request matches passport capabilities and resources
 * Does NOT verify signature or timestamps - call verifyPassport first
 */
export function validateAuthorizationRequest(
  claims: PassportClaims,
  request: Omit<AuthorizationRequest, 'passport'>
): { valid: boolean; reason?: string } {
  // Check capability
  if (!hasCapability(claims, request.capability)) {
    return {
      valid: false,
      reason: `Capability '${request.capability}' not granted in passport`,
    };
  }
  
  // Check resource scope
  if (!isResourceInScope(claims, request.resource)) {
    return {
      valid: false,
      reason: `Resource '${request.resource}' not in authorized scope`,
    };
  }
  
  return { valid: true };
}
