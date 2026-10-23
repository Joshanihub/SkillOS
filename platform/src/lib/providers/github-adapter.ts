/**
 * GitHub Provider Adapter with Agent Passport Integration
 * 
 * Demonstrates SDK delegation pattern:
 * 1. Agent presents passport
 * 2. Policy engine checks authorization
 * 3. If approved, provider adapter receives execution grant
 * 4. Provider executes + collects evidence
 * 5. Evidence receipt returned to agent
 * 
 * Architecture:
 * - Capability-based: maps capabilities to GitHub API scopes
 * - Evidence collection: automatic fingerprinting of all requests
 * - Cost tracking: GitHub API rate limit consumption
 * - Offline-first: policy decisions cached, verified locally
 */

import { Octokit } from '@octokit/rest';
import type {
  SignedPassport,
  AuthorizationRequest,
  AuthorizationResponse,
  ExecutionGrant,
  EvidenceReceipt,
  MoneyAmount,
} from '@/lib/agent-passport/types';
import { authorize } from '@/lib/agent-passport/policy';
import { collectEvidence } from '@/lib/agent-passport/evidence';
import { sha256 } from '@/lib/agent-passport/crypto';

/**
 * GitHub provider capabilities
 */
export type GitHubCapability =
  | 'repository.read'
  | 'repository.write'
  | 'repository.admin'
  | 'repository.delete'
  | 'pull_request.read'
  | 'pull_request.write'
  | 'pull_request.merge'
  | 'issue.read'
  | 'issue.write'
  | 'issue.close'
  | 'branch.create'
  | 'branch.delete'
  | 'commit.create'
  | 'release.create'
  | 'release.publish'
  | 'deployment.create'
  | 'deployment.trigger';

/**
 * GitHub operation request
 */
export interface GitHubOperation {
  /** Capability being exercised */
  capability: GitHubCapability;

  /** Target resource (e.g., "repository:owner/repo") */
  resource: string;

  /** Human-readable intent */
  intent: string;

  /** GitHub API method */
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

  /** GitHub API endpoint */
  endpoint: string;

  /** Request payload */
  payload?: Record<string, unknown>;

  /** GitHub authentication token */
  githubToken: string;
}

/**
 * GitHub operation result
 */
export interface GitHubOperationResult<T = unknown> {
  /** Success flag */
  success: boolean;

  /** Response data */
  data?: T;

  /** Error details */
  error?: {
    code: string;
    message: string;
    statusCode?: number;
  };

  /** Evidence receipt */
  evidence?: EvidenceReceipt;

  /** Rate limit information */
  rateLimit?: {
    limit: number;
    remaining: number;
    reset: Date;
    used: number;
  };
}

/**
 * GitHub Provider Adapter
 * 
 * Usage:
 * ```ts
 * const adapter = new GitHubProviderAdapter(passport, policyContext);
 * 
 * const result = await adapter.execute({
 *   capability: 'pull_request.merge',
 *   resource: 'repository:acme-corp/api',
 *   intent: 'Merge PR #42 after CI passes',
 *   method: 'PUT',
 *   endpoint: '/repos/acme-corp/api/pulls/42/merge',
 *   payload: { merge_method: 'squash' },
 *   githubToken: process.env.GITHUB_TOKEN,
 * });
 * ```
 */
export class GitHubProviderAdapter {
  private passport: SignedPassport;
  private policyContext: {
    requestIp?: string;
    userAgent?: string;
    environment?: string;
  };

  constructor(passport: SignedPassport, policyContext?: Record<string, unknown>) {
    this.passport = passport;
    this.policyContext = {
      requestIp: policyContext?.requestIp as string | undefined,
      userAgent: policyContext?.userAgent as string | undefined,
      environment: policyContext?.environment as string | undefined,
    };
  }

  /**
   * Execute a GitHub operation with passport authorization
   */
  async execute<T = unknown>(
    operation: GitHubOperation
  ): Promise<GitHubOperationResult<T>> {
    const startTime = new Date();

    try {
      // Step 1: Request authorization from policy engine
      const authRequest: AuthorizationRequest = {
        passport: this.passport,
        capability: operation.capability,
        resource: operation.resource,
        intent: operation.intent,
        context: {
          method: operation.method,
          endpoint: operation.endpoint,
          provider: 'github',
          ...this.policyContext,
        },
      };

      const authResponse = await authorize(authRequest, this.policyContext);

      // Step 2: Handle authorization decision
      if (authResponse.decision === 'DENY') {
        // Denied - collect evidence and return
        const evidence = await this.collectFailureEvidence(
          authResponse,
          operation,
          startTime,
          new Date(),
          'AUTHORIZATION_DENIED',
          authResponse.reason
        );

        return {
          success: false,
          error: {
            code: 'AUTHORIZATION_DENIED',
            message: authResponse.reason,
          },
          evidence,
        };
      }

      if (authResponse.decision === 'REQUIRE_APPROVAL') {
        // Requires human approval
        const evidence = await this.collectFailureEvidence(
          authResponse,
          operation,
          startTime,
          new Date(),
          'APPROVAL_REQUIRED',
          `Approval needed: ${authResponse.approvalRequestId}`
        );

        return {
          success: false,
          error: {
            code: 'APPROVAL_REQUIRED',
            message: `Human approval required. Request ID: ${authResponse.approvalRequestId}`,
          },
          evidence,
        };
      }

      if (authResponse.decision === 'INCONCLUSIVE') {
        // Policy engine couldn't decide
        const evidence = await this.collectFailureEvidence(
          authResponse,
          operation,
          startTime,
          new Date(),
          'POLICY_INCONCLUSIVE',
          authResponse.reason
        );

        return {
          success: false,
          error: {
            code: 'POLICY_INCONCLUSIVE',
            message: authResponse.reason,
          },
          evidence,
        };
      }

      // Step 3: Authorization granted - verify grant
      if (!authResponse.grant) {
        throw new Error('ALLOW decision must include execution grant');
      }

      const grant = authResponse.grant;

      // Check grant expiration
      if (new Date(grant.expiresAt) < new Date()) {
        const evidence = await this.collectFailureEvidence(
          authResponse,
          operation,
          startTime,
          new Date(),
          'GRANT_EXPIRED',
          'Execution grant expired before execution'
        );

        return {
          success: false,
          error: {
            code: 'GRANT_EXPIRED',
            message: 'Execution grant expired',
          },
          evidence,
        };
      }

      // Step 4: Execute GitHub operation
      const octokit = new Octokit({ auth: operation.githubToken });

      let response: any;
      let rateLimitInfo: GitHubOperationResult['rateLimit'];

      try {
        response = await octokit.request(
          `${operation.method} ${operation.endpoint}`,
          operation.payload || {}
        );

        // Extract rate limit headers
        rateLimitInfo = {
          limit: parseInt(response.headers['x-ratelimit-limit'] || '5000'),
          remaining: parseInt(response.headers['x-ratelimit-remaining'] || '5000'),
          reset: new Date(parseInt(response.headers['x-ratelimit-reset'] || '0') * 1000),
          used: parseInt(response.headers['x-ratelimit-used'] || '0'),
        };

      } catch (err: any) {
        // GitHub API error
        const endTime = new Date();
        const evidence = await this.collectFailureEvidence(
          authResponse,
          operation,
          startTime,
          endTime,
          err.status || 'GITHUB_API_ERROR',
          err.message
        );

        return {
          success: false,
          error: {
            code: `GITHUB_${err.status || 'ERROR'}`,
            message: err.message,
            statusCode: err.status,
          },
          evidence,
        };
      }

      // Step 5: Collect success evidence
      const endTime = new Date();
      const evidence = await this.collectSuccessEvidence(
        authResponse,
        operation,
        grant,
        response.data,
        startTime,
        endTime,
        rateLimitInfo
      );

      return {
        success: true,
        data: response.data as T,
        evidence,
        rateLimit: rateLimitInfo,
      };

    } catch (error: any) {
      // Unexpected error
      const endTime = new Date();
      const evidence = await this.collectFailureEvidence(
        {
          decision: 'DENY',
          decisionId: 'error',
          reason: error.message,
          policyReference: {
            hash: 'unknown',
            version: 'unknown',
            name: 'unknown',
          },
          timestamp: new Date().toISOString(),
        },
        operation,
        startTime,
        endTime,
        'INTERNAL_ERROR',
        error.message
      );

      return {
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: error.message,
        },
        evidence,
      };
    }
  }

  /**
   * Collect evidence for successful execution
   */
  private async collectSuccessEvidence(
    authResponse: AuthorizationResponse,
    operation: GitHubOperation,
    grant: ExecutionGrant,
    responseData: unknown,
    startedAt: Date,
    completedAt: Date,
    rateLimit?: GitHubOperationResult['rateLimit']
  ): Promise<EvidenceReceipt> {
    if (!authResponse.passportJti || authResponse.decisionRecorded === false) {
      throw new Error('Cannot record a successful operation without a persisted authorization decision and verified passport.');
    }

    // Compute request fingerprint (no secrets)
    const requestFingerprint = await sha256(
      JSON.stringify({
        method: operation.method,
        endpoint: operation.endpoint,
        payload: operation.payload || {},
      })
    );

    // Estimate cost (GitHub doesn't charge per API call, but rate limits matter)
    const cost: MoneyAmount = {
      currency: 'RATE_LIMIT_UNITS',
      amount: '1', // 1 API call = 1 rate limit unit
    };

    return await collectEvidence({
      decisionId: authResponse.decisionId,
      passportJti: authResponse.passportJti,
      capability: operation.capability,
      resource: operation.resource,
      request: {
        method: operation.method,
        path: operation.endpoint,
        body: operation.payload,
        headers: {
          'User-Agent': this.policyContext.userAgent || 'SkillOS-Agent',
        },
      },
      model: undefined, // No AI model involved
      result: {
        artifact: responseData,
        size: JSON.stringify(responseData).length,
      },
      approvalId: undefined,
      outcome: 'COMPLETED',
      outcomeReason: 'GitHub operation completed successfully',
      errorCode: undefined,
      cost,
      startedAt,
      completedAt,
    });
  }

  /**
   * Collect evidence for failed execution
   */
  private async collectFailureEvidence(
    authResponse: AuthorizationResponse,
    operation: GitHubOperation,
    startedAt: Date,
    completedAt: Date,
    errorCode: string,
    errorMessage: string
  ): Promise<EvidenceReceipt | undefined> {
    if (!authResponse.passportJti || authResponse.decisionRecorded === false) {
      return undefined;
    }

    const requestFingerprint = await sha256(
      JSON.stringify({
        method: operation.method,
        endpoint: operation.endpoint,
        payload: operation.payload || {},
      })
    );

    return await collectEvidence({
      decisionId: authResponse.decisionId,
      passportJti: authResponse.passportJti,
      capability: operation.capability,
      resource: operation.resource,
      request: {
        method: operation.method,
        path: operation.endpoint,
        body: operation.payload,
        headers: {
          'User-Agent': this.policyContext.userAgent || 'SkillOS-Agent',
        },
      },
      model: undefined,
      result: undefined,
      approvalId: authResponse.approvalRequestId,
      outcome: authResponse.decision === 'INCONCLUSIVE'
        ? 'INCONCLUSIVE'
        : authResponse.decision === 'DENY' || authResponse.decision === 'REQUIRE_APPROVAL' || errorCode === 'GRANT_EXPIRED'
          ? 'NOT_EXECUTED'
          : 'FAILED',
      outcomeReason: errorMessage,
      errorCode,
      cost: undefined,
      startedAt,
      completedAt,
    });
  }

  /**
   * Batch operations with shared policy check
   * 
   * Useful for multi-step operations (e.g., create branch → commit → PR)
   */
  async executeBatch<T = unknown>(
    operations: GitHubOperation[]
  ): Promise<GitHubOperationResult<T>[]> {
    const results: GitHubOperationResult<T>[] = [];

    for (const operation of operations) {
      const result = await this.execute<T>(operation);
      results.push(result);

      // Stop on first failure
      if (!result.success) {
        break;
      }
    }

    return results;
  }

  /**
   * Map capability to GitHub OAuth scopes
   * 
   * Used during passport issuance to validate requested capabilities
   * match available GitHub token scopes
   */
  static capabilityToScopes(capability: GitHubCapability): string[] {
    const scopeMap: Record<GitHubCapability, string[]> = {
      'repository.read': ['repo:status', 'public_repo'],
      'repository.write': ['repo'],
      'repository.admin': ['repo', 'delete_repo'],
      'repository.delete': ['delete_repo'],
      'pull_request.read': ['repo:status'],
      'pull_request.write': ['repo'],
      'pull_request.merge': ['repo'],
      'issue.read': ['repo:status', 'public_repo'],
      'issue.write': ['repo'],
      'issue.close': ['repo'],
      'branch.create': ['repo'],
      'branch.delete': ['repo'],
      'commit.create': ['repo'],
      'release.create': ['repo'],
      'release.publish': ['repo'],
      'deployment.create': ['repo', 'repo_deployment'],
      'deployment.trigger': ['repo_deployment'],
    };

    return scopeMap[capability] || [];
  }
}

/**
 * Example: Create a pull request with agent passport
 * 
 * ```ts
 * const passport = await issuePassport({
 *   agent: { name: 'PR-Bot', clientId: 'bot-123', version: '1.0.0', platform: 'skillos' },
 *   purpose: 'Create pull request for feature branch',
 *   capabilities: ['pull_request.write', 'branch.create'],
 *   resources: ['repository:acme-corp/api'],
 *   constraints: {
 *     durationSeconds: 3600, // 1 hour
 *     maxActions: 5,
 *   },
 * }, issuer, subject, signingKey, 'github', policyHash, policyName);
 * 
 * const adapter = new GitHubProviderAdapter(passport.passport);
 * 
 * const result = await adapter.execute({
 *   capability: 'pull_request.write',
 *   resource: 'repository:acme-corp/api',
 *   intent: 'Create PR for feature X',
 *   method: 'POST',
 *   endpoint: '/repos/acme-corp/api/pulls',
 *   payload: {
 *     title: 'Feature X implementation',
 *     head: 'feature-x',
 *     base: 'main',
 *     body: 'Implements feature X as specified',
 *   },
 *   githubToken: process.env.GITHUB_TOKEN!,
 * });
 * 
 * if (result.success) {
 *   console.log('PR created:', result.data);
 *   console.log('Evidence:', result.evidence.receiptId);
 * }
 * ```
 */
