/**
 * Canonical Policy Bundles (Phase C - Item 4)
 *
 * Implements standard, auditable policy bundles for the 4 core agent workloads:
 * 1. code_review
 * 2. creative_generation
 * 3. research_intelligence
 * 4. cloud_deployment
 *
 * These bundles specify allowedCapabilities, deniedCapabilities, requiresApproval,
 * and quantitative constraints. They can be stored in the DB (PolicyBundle model)
 * or evaluated in-memory with stable SHA-256 policy content hashes.
 */

import { sha256 } from './crypto';

export interface PolicyBundleDefinition {
  name: string;
  version: string;
  description: string;
  category: 'code' | 'creative' | 'research' | 'deployment' | 'financial';
  allowedCapabilities: string[];
  deniedCapabilities: string[];
  requiresApproval: string[];
  constraints: {
    maxDurationMs: number;
    maxCostUsd: number;
    allowedModelProviders: string[];
    networkIsolation: boolean;
    requireProofOfIntent: boolean;
  };
}

export const CANONICAL_POLICY_BUNDLES: Record<string, PolicyBundleDefinition> = {
  code_review: {
    name: 'code_review',
    version: '1.0.0',
    description: 'Enforces safe static analysis, PR review, and linting without repository mutation or credential leakage',
    category: 'code',
    allowedCapabilities: [
      'repository.read',
      'evaluation.run',
      'ast.parse',
      'static_analysis.execute',
      'report.generate',
      'pr.comment',
    ],
    deniedCapabilities: [
      'repository.write',
      'remote.push',
      'secret.read',
      'env.export',
      'production.deploy',
    ],
    requiresApproval: [
      'repository.fork',
      'branch.delete',
      'pull_request.merge',
    ],
    constraints: {
      maxDurationMs: 120_000,
      maxCostUsd: 0.50,
      allowedModelProviders: ['anthropic', 'openai', 'google'],
      networkIsolation: true,
      requireProofOfIntent: true,
    },
  },

  creative_generation: {
    name: 'creative_generation',
    version: '1.0.0',
    description: 'Governs multimodal asset synthesis and copy drafting with bounded budgets and privacy safeguards',
    category: 'creative',
    allowedCapabilities: [
      'creative.generate',
      'asset.render',
      'prompt.optimize',
      'copy.draft',
      'format.convert',
    ],
    deniedCapabilities: [
      'pii.extract',
      'credential.access',
      'system.modify',
      'account.impersonate',
    ],
    requiresApproval: [
      'content.publish',
      'social.broadcast',
      'budget.override',
    ],
    constraints: {
      maxDurationMs: 180_000,
      maxCostUsd: 2.50,
      allowedModelProviders: ['anthropic', 'openai', 'google', 'mistral'],
      networkIsolation: false,
      requireProofOfIntent: false,
    },
  },

  research_intelligence: {
    name: 'research_intelligence',
    version: '1.0.0',
    description: 'Permits grounded multi-source research, citation verification, and data aggregation with anti-scrape guards',
    category: 'research',
    allowedCapabilities: [
      'knowledge.query',
      'web.search',
      'document.read',
      'citation.verify',
      'summary.generate',
      'data.aggregate',
    ],
    deniedCapabilities: [
      'credential.read',
      'database.write',
      'system.execute',
      'exploit.test',
    ],
    requiresApproval: [
      'external.export',
      'bulk.download',
      'data.scrape_restricted',
    ],
    constraints: {
      maxDurationMs: 90_000,
      maxCostUsd: 0.75,
      allowedModelProviders: ['anthropic', 'openai', 'google', 'mistral'],
      networkIsolation: false,
      requireProofOfIntent: true,
    },
  },

  cloud_deployment: {
    name: 'cloud_deployment',
    version: '1.0.0',
    description: 'Guards infrastructure and release pipelines with strict mandatory human approval for all mutations',
    category: 'deployment',
    allowedCapabilities: [
      'telemetry.read',
      'config.validate',
      'dry_run.simulate',
      'health.inspect',
      'diff.compute',
    ],
    deniedCapabilities: [
      'database.drop',
      'iam.grant_admin',
      'audit.disable',
      'firewall.open',
    ],
    requiresApproval: [
      'production.deploy',
      'traffic.shift',
      'rollback.execute',
      'dns.modify',
      'secret.rotate',
    ],
    constraints: {
      maxDurationMs: 300_000,
      maxCostUsd: 5.00,
      allowedModelProviders: ['anthropic', 'google'],
      networkIsolation: true,
      requireProofOfIntent: true,
    },
  },
};

/**
 * Computes deterministic SHA-256 hash for a policy bundle definition
 */
export async function computePolicyBundleHash(bundle: PolicyBundleDefinition): Promise<string> {
  const normalized = {
    name: bundle.name,
    version: bundle.version,
    category: bundle.category,
    allowed: [...bundle.allowedCapabilities].sort(),
    denied: [...bundle.deniedCapabilities].sort(),
    requiresApproval: [...bundle.requiresApproval].sort(),
    constraints: bundle.constraints,
  };
  return sha256(JSON.stringify(normalized));
}

/**
 * Get canonical policy bundle by name
 */
export function getCanonicalPolicyBundle(name: string): PolicyBundleDefinition | null {
  return CANONICAL_POLICY_BUNDLES[name] ?? null;
}

/**
 * List all available canonical policy bundles
 */
export function listCanonicalPolicyBundles(): PolicyBundleDefinition[] {
  return Object.values(CANONICAL_POLICY_BUNDLES);
}
