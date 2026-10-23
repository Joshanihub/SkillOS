/**
 * Skill Manifest v2 - Machine-Readable Policy
 * 
 * Extends prose SDS files with enforceable capability contracts
 * Manifests specify what a skill can/cannot do and what evidence is required
 */

import { z } from 'zod';
import * as yaml from 'yaml';
import { readFile } from 'fs/promises';
import { join } from 'path';

export const MAX_SKILL_MANIFEST_ITEMS = 100;
export const MAX_SKILL_MANIFEST_ITEM_LENGTH = 256;
export const MAX_SKILL_MANIFEST_BYTES = 64 * 1024;

const manifestStringListSchema = z.array(
  z.string().max(MAX_SKILL_MANIFEST_ITEM_LENGTH)
).max(MAX_SKILL_MANIFEST_ITEMS);

/**
 * Skill Manifest Schema v2
 * 
 * Stored as YAML alongside prose SDS files
 * Example: tourism-specialist-v1.0.0.manifest.yaml
 */
export const SkillManifestSchema = z.object({
  /** Manifest version (semantic versioning) */
  manifestVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
  
  /** Skill identifier (matches SDS skill_name) */
  skillName: z.string(),
  
  /** Skill version (matches SDS version) */
  skillVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
  
  /** Human-readable description */
  description: z.string(),
  
  /** Capabilities this skill requires */
  inputs: manifestStringListSchema.optional().default([]),
  
  /** Capabilities this skill can execute */
  allowedActions: manifestStringListSchema,
  
  /** Actions that require explicit human approval */
  requiresApproval: manifestStringListSchema.optional().default([]),
  
  /** Actions explicitly prohibited for this skill */
  prohibitedActions: manifestStringListSchema.optional().default([]),
  
  /** Evidence requirements for executions */
  evidenceRequirements: z.object({
    /** Always capture these fields in receipts */
    requiredFields: manifestStringListSchema.optional().default([]),
    
    /** Minimum evidence retention period (days) */
    retentionDays: z.number().min(1).optional(),
    
    /** Model outputs must be captured */
    captureOutputs: z.boolean().optional().default(false),
    
    /** User inputs must be captured */
    captureInputs: z.boolean().optional().default(false),
  }).optional(),
  
  /** Policy on execution failures */
  failurePolicy: z.enum([
    'inconclusive_blocks_execution', // Default to INCONCLUSIVE on errors
    'allow_degraded',                 // Allow execution with degraded capabilities
    'deny_on_failure',                // Deny access if any check fails
  ]).optional().default('inconclusive_blocks_execution'),
  
  /** Resource scope restrictions */
  resourceConstraints: z.object({
    /** Allowed resource types (e.g., ['repository', 'creative_asset']) */
    allowedTypes: manifestStringListSchema.optional(),
    
    /** Maximum resource size (bytes) */
    maxSize: z.number().optional(),
    
    /** Allowed file extensions */
    allowedExtensions: manifestStringListSchema.optional(),
  }).optional(),
  
  /** Cost and rate limits */
  limits: z.object({
    /** Maximum cost per execution (USD) */
    maxCostPerExecution: z.number().finite().min(0).optional(),
    
    /** Maximum cost per day (USD) */
    maxCostPerDay: z.number().finite().min(0).optional(),
    
    /** Maximum executions per hour */
    maxExecutionsPerHour: z.number().int().positive().optional(),
    
    /** Maximum executions per day */
    maxExecutionsPerDay: z.number().int().positive().optional(),
  }).optional(),
  
  /** Compliance and regulatory requirements */
  compliance: z.object({
    /** Data residency requirements (ISO 3166 country codes) */
    dataResidency: manifestStringListSchema.optional(),
    
    /** Required certifications */
    certifications: manifestStringListSchema.optional(),
    
    /** PII handling level */
    piiHandling: z.enum(['none', 'limited', 'standard', 'sensitive', 'prohibited']).optional(),
    
    /** Encryption requirements */
    encryptionRequired: z.boolean().optional(),
  }).optional(),
  
  /** Model requirements */
  modelRequirements: z.object({
    /** Minimum model capabilities */
    minCapabilities: manifestStringListSchema.optional(),
    
    /** Prohibited models */
    prohibitedModels: manifestStringListSchema.optional(),
    
    /** Required model certifications */
    requiredCertifications: manifestStringListSchema.optional(),
  }).optional(),
  
  /** External dependencies */
  dependencies: z.object({
    /** Required external services */
    services: manifestStringListSchema.optional(),
    
    /** Required APIs */
    apis: manifestStringListSchema.optional(),
    
    /** Required credentials */
    credentials: manifestStringListSchema.optional(),
  }).optional(),
  
  /** Metadata */
  metadata: z.object({
    /** Author/maintainer */
    author: z.string().optional(),
    
    /** License (SPDX identifier) */
    license: z.string().optional(),
    
    /** Tags for categorization */
    tags: manifestStringListSchema.optional(),
    
    /** Documentation URL */
    documentationUrl: z.string().url().optional(),
    
    /** Support contact */
    supportContact: z.string().optional(),
  }).optional(),
});

export type SkillManifest = z.infer<typeof SkillManifestSchema>;

/**
 * Load and validate a skill manifest
 */
export async function loadSkillManifest(
  manifestPath: string
): Promise<{ success: true; manifest: SkillManifest } | { success: false; error: string }> {
  try {
    // Read YAML file
    const content = await readFile(manifestPath, 'utf-8');
    if (Buffer.byteLength(content, 'utf8') > MAX_SKILL_MANIFEST_BYTES) {
      return {
        success: false,
        error: `Manifest exceeds the ${MAX_SKILL_MANIFEST_BYTES}-byte size limit`,
      };
    }
    
    // Parse YAML
    const parsed = yaml.parse(content);
    
    // Validate against schema
    const validation = SkillManifestSchema.safeParse(parsed);
    
    if (!validation.success) {
      return {
        success: false,
        error: `Manifest validation failed: ${validation.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
      };
    }
    
    return { success: true, manifest: validation.data };
  } catch (error) {
    if (error instanceof Error) {
      return { success: false, error: error.message };
    }
    return { success: false, error: 'Unknown error loading manifest' };
  }
}

/**
 * Check if an action is allowed by skill manifest
 */
export function isActionAllowed(
  manifest: SkillManifest,
  action: string
): { allowed: boolean; reason?: string; requiresApproval: boolean } {
  // Check prohibited first
  if (manifest.prohibitedActions.includes(action)) {
    return {
      allowed: false,
      reason: `Action '${action}' is explicitly prohibited by skill manifest`,
      requiresApproval: false,
    };
  }
  
  // Check allowed
  if (!manifest.allowedActions.includes(action)) {
    return {
      allowed: false,
      reason: `Action '${action}' is not in allowed actions list`,
      requiresApproval: false,
    };
  }
  
  // Check if requires approval
  const requiresApproval = manifest.requiresApproval.includes(action);
  
  return {
    allowed: true,
    requiresApproval,
  };
}

/**
 * Validate resource against manifest constraints
 */
export function validateResource(
  manifest: SkillManifest,
  resource: {
    type: string;
    size?: number;
    extension?: string;
  }
): { valid: boolean; reason?: string } {
  if (!manifest.resourceConstraints) {
    return { valid: true };
  }
  
  const constraints = manifest.resourceConstraints;
  
  // Check type
  if (constraints.allowedTypes && !constraints.allowedTypes.includes(resource.type)) {
    return {
      valid: false,
      reason: `Resource type '${resource.type}' not allowed. Allowed: ${constraints.allowedTypes.join(', ')}`,
    };
  }
  
  // Check size
  if (constraints.maxSize && resource.size && resource.size > constraints.maxSize) {
    return {
      valid: false,
      reason: `Resource size ${resource.size} bytes exceeds maximum ${constraints.maxSize} bytes`,
    };
  }
  
  // Check extension
  if (constraints.allowedExtensions && resource.extension) {
    if (!constraints.allowedExtensions.includes(resource.extension)) {
      return {
        valid: false,
        reason: `File extension '${resource.extension}' not allowed. Allowed: ${constraints.allowedExtensions.join(', ')}`,
      };
    }
  }
  
  return { valid: true };
}

/**
 * Check if execution is within limits
 */
export async function checkExecutionLimits(
  manifest: SkillManifest,
  skillName: string,
  cost?: number
): Promise<{ allowed: boolean; reason?: string }> {
  if (!manifest.limits) {
    return { allowed: true };
  }
  
  const limits = manifest.limits;

  if (limits.maxCostPerExecution !== undefined) {
    if (cost === undefined || !Number.isFinite(cost) || cost < 0) {
      return {
        allowed: false,
        reason: `A valid measured cost is required to enforce '${skillName}' maxCostPerExecution.`,
      };
    }
    if (cost > limits.maxCostPerExecution) {
      return {
        allowed: false,
        reason: `Execution cost $${cost} exceeds limit $${limits.maxCostPerExecution}`,
      };
    }
  }

  if (limits.maxCostPerDay !== undefined || limits.maxExecutionsPerHour !== undefined || limits.maxExecutionsPerDay !== undefined) {
    return {
      allowed: false,
      reason: `Time-window limits for '${skillName}' cannot be verified by this runtime; no execution is allowed.`,
    };
  }

  return { allowed: true };
}

/**
 * Generate policy bundle from skill manifest
 * 
 * Converts manifest into PolicyBundle format for enforcement
 */
export function manifestToPolicyBundle(manifest: SkillManifest): {
  name: string;
  version: string;
  description: string;
  allowedCapabilities: string[];
  deniedCapabilities: string[];
  requiresApproval: string[];
  constraints: Record<string, unknown>;
} {
  return {
    name: `${manifest.skillName}_policy`,
    version: manifest.manifestVersion,
    description: manifest.description,
    allowedCapabilities: manifest.allowedActions,
    deniedCapabilities: manifest.prohibitedActions,
    requiresApproval: manifest.requiresApproval,
    constraints: {
      inputs: manifest.inputs,
      evidenceRequirements: manifest.evidenceRequirements,
      resourceConstraints: manifest.resourceConstraints,
      limits: manifest.limits,
      compliance: manifest.compliance,
      modelRequirements: manifest.modelRequirements,
      dependencies: manifest.dependencies,
      failurePolicy: manifest.failurePolicy,
    },
  };
}

/**
 * Create a default manifest template for a skill
 */
export function createManifestTemplate(
  skillName: string,
  skillVersion: string,
  displayName: string
): string {
  const template: SkillManifest = {
    manifestVersion: '1.0.0',
    skillName,
    skillVersion,
    description: `Policy manifest for ${displayName}`,
    inputs: ['knowledge.read'],
    allowedActions: [
      'knowledge.read',
      'document.create',
      'analysis.execute',
    ],
    requiresApproval: [
      'external_api.call',
      'data.export',
    ],
    prohibitedActions: [
      'system.modify',
      'credential.access',
      'deployment.execute',
    ],
    evidenceRequirements: {
      requiredFields: ['capability', 'resource', 'outcome'],
      retentionDays: 90,
      captureOutputs: false,
      captureInputs: false,
    },
    failurePolicy: 'inconclusive_blocks_execution',
    resourceConstraints: {
      allowedTypes: ['document', 'knowledge_base'],
      maxSize: 10485760, // 10MB
    },
    limits: {
      maxCostPerExecution: 1.0,
      maxCostPerDay: 10.0,
      maxExecutionsPerHour: 100,
    },
    compliance: {
      piiHandling: 'limited',
      encryptionRequired: true,
    },
    metadata: {
      author: 'SkillOS Labs Inc',
      license: 'Apache-2.0',
      tags: [skillName.replace(/_/g, '-')],
    },
  };
  
  return yaml.stringify(template, {
    indent: 2,
    lineWidth: 100,
  });
}
