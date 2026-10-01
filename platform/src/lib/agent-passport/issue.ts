/**
 * Agent Passport Issuance
 * 
 * Issue new delegations with capability constraints
 * Implements monotonic scope reduction for delegation chains
 */

import { signJWT, generateSecureId, sha256 } from './crypto';
import type {
  SignedPassport,
  PassportClaims,
  IssuePassportRequest,
  Capability,
  ResourceScope,
  PassportConstraints,
  DelegationReference,
  Ed25519KeyPair,
} from './types';
import { verifyPassport, hasCapability, isResourceInScope } from './verify';
import type { PublicKeyLookup, RevocationCheck } from './verify';

/**
 * Issue a new Agent Passport
 * 
 * Process:
 * 1. Validate request (capabilities, resources, constraints)
 * 2. If delegating, verify parent passport and enforce scope reduction
 * 3. Generate unique JTI
 * 4. Build claims with standard + custom fields
 * 5. Sign with Ed25519 private key
 * 6. Return signed JWT
 * 
 * @param request - Issuance request with agent, purpose, capabilities
 * @param issuer - Organization ID issuing the passport
 * @param subject - User ID or service principal
 * @param signingKey - Ed25519 keypair for signing
 * @param audience - Target service audience
 * @param policyHash - SHA-256 hash of policy document
 * @param policyName - Human-readable policy name
 * @param lookupPublicKey - Function to lookup public keys (for delegation)
 * @param checkRevocation - Function to check revocation (for delegation)
 * @returns Signed passport JWT or error
 */
export async function issuePassport(
  request: IssuePassportRequest,
  issuer: string,
  subject: string,
  signingKey: Ed25519KeyPair,
  audience: string,
  policyHash: string,
  policyName: string,
  lookupPublicKey?: PublicKeyLookup,
  checkRevocation?: RevocationCheck
): Promise<{ success: true; passport: SignedPassport; jti: string } | { success: false; error: string }> {
  try {
    // Validate request
    const validation = validateIssueRequest(request);
    if (!validation.valid) {
      return { success: false, error: validation.error! };
    }
    
    // Handle delegation (parent passport verification)
    let delegationChain: DelegationReference[] = [];
    let delegationDepth = 0;
    
    if (request.parentPassport) {
      if (!lookupPublicKey) {
        return { success: false, error: 'Cannot verify parent passport: no key lookup function provided' };
      }
      
      // Verify parent passport
      const parentVerification = await verifyPassport(
        request.parentPassport,
        { audience, checkRevocation: true },
        lookupPublicKey,
        checkRevocation
      );
      
      if (!parentVerification.valid) {
        return {
          success: false,
          error: `Parent passport verification failed: ${parentVerification.error}`,
        };
      }
      
      const parentClaims = parentVerification.claims!;
      
      // Enforce scope reduction (child cannot widen capabilities)
      const scopeCheck = enforceMonotonicScopeReduction(
        request.capabilities,
        request.resources,
        parentClaims.capabilities,
        parentClaims.resources
      );
      
      if (!scopeCheck.valid) {
        return {
          success: false,
          error: scopeCheck.error!,
        };
      }
      
      // Inherit parent's delegation chain
      delegationChain = [
        ...parentClaims.delegationChain,
        {
          jti: parentClaims.jti,
          signature: request.parentPassport.split('.')[2], // Extract signature
          issuer: parentClaims.iss,
        },
      ];
      
      delegationDepth = delegationChain.length;
      
      // Check max delegation depth (10 levels max)
      if (delegationDepth > 10) {
        return {
          success: false,
          error: 'Maximum delegation depth exceeded (10 levels)',
        };
      }
      
      // Inherit constraints (child cannot relax parent constraints)
      request.constraints = mergeConstraints(
        request.constraints,
        parentClaims.constraints
      );
    }
    
    // Generate unique JTI
    const jti = `pass_${generateSecureId()}`;
    
    // Calculate timestamps
    const now = new Date();
    const iat = Math.floor(now.getTime() / 1000);
    const exp = iat + request.constraints.durationSeconds;
    const expiresAt = new Date(exp * 1000).toISOString();
    
    // Build constraints
    const constraints: PassportConstraints = {
      expiresAt,
      maxSpend: request.constraints.maxSpend,
      maxActions: request.constraints.maxActions,
      humanApprovalRequired: request.constraints.humanApprovalRequired,
      rateLimit: request.constraints.rateLimit,
      allowedIpRanges: request.constraints.allowedIpRanges,
      allowedTimeWindows: request.constraints.allowedTimeWindows,
    };
    
    // Assign agent ID
    const agentId = `agent_${generateSecureId()}`;
    
    // Build claims
    const claims: PassportClaims = {
      // Standard JWT claims
      iss: issuer,
      sub: subject,
      aud: audience,
      iat,
      exp,
      jti,
      
      // Custom claims
      agent: {
        ...request.agent,
        id: agentId,
      },
      purpose: request.purpose,
      capabilities: request.capabilities,
      resources: request.resources,
      constraints,
      policyVersion: policyHash,
      delegationChain,
      metadata: request.metadata,
    };
    
    // Sign the passport
    const passport = await signJWT(claims, signingKey);
    
    return {
      success: true,
      passport,
      jti,
    };
    
  } catch (error) {
    console.error('[passport-issue] Unexpected error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error during issuance',
    };
  }
}

/**
 * Validate issuance request
 */
function validateIssueRequest(
  request: IssuePassportRequest
): { valid: boolean; error?: string } {
  // Check agent info
  if (!request.agent.name || !request.agent.clientId) {
    return { valid: false, error: 'Agent name and clientId are required' };
  }
  
  if (!request.agent.version || !request.agent.platform) {
    return { valid: false, error: 'Agent version and platform are required' };
  }
  
  // Check purpose
  if (!request.purpose || request.purpose.length < 10) {
    return { valid: false, error: 'Purpose must be at least 10 characters' };
  }
  
  if (request.purpose.length > 500) {
    return { valid: false, error: 'Purpose must be at most 500 characters' };
  }
  
  // Check capabilities
  if (!request.capabilities || request.capabilities.length === 0) {
    return { valid: false, error: 'At least one capability is required' };
  }
  
  // Validate capability format (domain.action)
  for (const cap of request.capabilities) {
    if (!/^[a-z_]+\.[a-z_]+$/.test(cap)) {
      return {
        valid: false,
        error: `Invalid capability format: '${cap}' (expected format: domain.action)`,
      };
    }
  }
  
  // Check resources
  if (!request.resources || request.resources.length === 0) {
    return { valid: false, error: 'At least one resource scope is required' };
  }
  
  // Validate resource format (type:identifier)
  for (const resource of request.resources) {
    if (!/^[a-z_]+:[a-zA-Z0-9_/*-]+$/.test(resource)) {
      return {
        valid: false,
        error: `Invalid resource format: '${resource}' (expected format: type:identifier)`,
      };
    }
  }
  
  // Check duration
  if (request.constraints.durationSeconds < 60) {
    return { valid: false, error: 'Duration must be at least 60 seconds' };
  }
  
  if (request.constraints.durationSeconds > 86400 * 30) {
    return { valid: false, error: 'Duration must be at most 30 days' };
  }
  
  // Check max spend if present
  if (request.constraints.maxSpend) {
    const amount = parseFloat(request.constraints.maxSpend.amount);
    if (isNaN(amount) || amount <= 0) {
      return { valid: false, error: 'maxSpend amount must be a positive number' };
    }
    
    if (!/^[A-Z]{3}$/.test(request.constraints.maxSpend.currency)) {
      return { valid: false, error: 'maxSpend currency must be 3-letter ISO 4217 code' };
    }
  }
  
  // Check max actions if present
  if (request.constraints.maxActions !== undefined) {
    if (request.constraints.maxActions < 1) {
      return { valid: false, error: 'maxActions must be at least 1' };
    }
  }
  
  return { valid: true };
}

/**
 * Enforce monotonic scope reduction in delegation
 * 
 * Child passports cannot widen capabilities or resource access
 * beyond what the parent has
 */
function enforceMonotonicScopeReduction(
  childCapabilities: Capability[],
  childResources: ResourceScope[],
  parentCapabilities: Capability[],
  parentResources: ResourceScope[]
): { valid: boolean; error?: string } {
  // Check all child capabilities are subset of parent
  for (const childCap of childCapabilities) {
    if (!parentCapabilities.includes(childCap)) {
      return {
        valid: false,
        error: `Capability '${childCap}' not granted in parent passport`,
      };
    }
  }
  
  // Check all child resources are subset of parent (with wildcard support)
  for (const childResource of childResources) {
    const isInParentScope = parentResources.some(parentResource => {
      // Exact match
      if (parentResource === childResource) return true;
      
      // Parent has wildcard covering child
      if (parentResource.endsWith('/*')) {
        const prefix = parentResource.slice(0, -2);
        return childResource.startsWith(prefix + '/');
      }
      
      if (parentResource.endsWith(':*')) {
        const prefix = parentResource.slice(0, -1);
        return childResource.startsWith(prefix);
      }
      
      return false;
    });
    
    if (!isInParentScope) {
      return {
        valid: false,
        error: `Resource '${childResource}' not in parent's authorized scope`,
      };
    }
  }
  
  return { valid: true };
}

/**
 * Merge child and parent constraints (child cannot relax parent)
 */
function mergeConstraints(
  child: Omit<PassportConstraints, 'expiresAt'> & { durationSeconds: number },
  parent: PassportConstraints
): typeof child {
  const parentExpUnix = Math.floor(new Date(parent.expiresAt).getTime() / 1000);
  const childExpUnix = Math.floor(Date.now() / 1000) + child.durationSeconds;
  
  // Child cannot live longer than parent
  const merged = { ...child };
  if (childExpUnix > parentExpUnix) {
    merged.durationSeconds = parentExpUnix - Math.floor(Date.now() / 1000);
  }
  
  // Child cannot spend more than parent's remaining budget
  if (parent.maxSpend && child.maxSpend) {
    const parentAmount = parseFloat(parent.maxSpend.amount);
    const childAmount = parseFloat(child.maxSpend.amount);
    
    if (child.maxSpend.currency === parent.maxSpend.currency) {
      if (childAmount > parentAmount) {
        merged.maxSpend = { ...parent.maxSpend };
      }
    }
  } else if (parent.maxSpend && !child.maxSpend) {
    // Inherit parent's budget limit
    merged.maxSpend = { ...parent.maxSpend };
  }
  
  // Child cannot exceed parent's action limit
  if (parent.maxActions !== undefined) {
    if (child.maxActions === undefined || child.maxActions > parent.maxActions) {
      merged.maxActions = parent.maxActions;
    }
  }
  
  // Merge approval requirements (union - if either requires approval, child must too)
  if (parent.humanApprovalRequired) {
    merged.humanApprovalRequired = [
      ...(child.humanApprovalRequired || []),
      ...parent.humanApprovalRequired,
    ].filter((v, i, a) => a.indexOf(v) === i); // unique
  }
  
  // Merge IP restrictions (intersection - child must be within parent's ranges)
  if (parent.allowedIpRanges) {
    if (child.allowedIpRanges) {
      // Take most restrictive (intersection)
      merged.allowedIpRanges = child.allowedIpRanges.filter(childRange =>
        parent.allowedIpRanges!.some(parentRange => 
          isIpRangeSubset(childRange, parentRange)
        )
      );
    } else {
      // Inherit parent's restrictions
      merged.allowedIpRanges = [...parent.allowedIpRanges];
    }
  }
  
  // Merge time windows (intersection - child must be within parent's windows)
  if (parent.allowedTimeWindows) {
    if (child.allowedTimeWindows) {
      merged.allowedTimeWindows = intersectTimeWindows(
        child.allowedTimeWindows,
        parent.allowedTimeWindows
      );
    } else {
      merged.allowedTimeWindows = [...parent.allowedTimeWindows];
    }
  }
  
  return merged;
}

/**
 * Check if child IP range is subset of parent range
 * 
 * Simplified check - full CIDR math would require ip-address library
 * For now, require exact match or parent is superset
 */
function isIpRangeSubset(child: string, parent: string): boolean {
  // Exact match
  if (child === parent) return true;
  
  // Parent allows all
  if (parent === '0.0.0.0/0' || parent === '::/0') return true;
  
  // TODO: Implement proper CIDR subset checking
  // For MVP, require exact match
  return false;
}

/**
 * Intersect time windows (child must be within parent's windows)
 */
function intersectTimeWindows(
  child: PassportConstraints['allowedTimeWindows'],
  parent: PassportConstraints['allowedTimeWindows']
): PassportConstraints['allowedTimeWindows'] {
  if (!child || !parent) return child || parent;
  
  // For MVP, return child windows if they're more restrictive
  // Full implementation would compute actual time intersection
  return child.length <= parent.length ? child : parent;
}
