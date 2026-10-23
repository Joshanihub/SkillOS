/**
 * SkillOS Labs Inc MCP Runtime — Shared Types
 * Defines the data structures for parsed skills and session state.
 */

// ─── Skill Metadata (Component 1 YAML frontmatter) ───────────────────────────

export interface SkillMetadata {
  skill_name: string;
  display_name: string;
  version: string;
  status: "stable" | "beta" | "experimental" | "deprecated";
  domain: string;
  subdomain: string;
  tier: 0 | 1 | 2 | 3 | 4;
  access_level: "ordinary" | "premium" | "enterprise_only" | "invalid";
  license: string;
  created: string;
  last_reviewed: string;
  languages: string[];
  platforms: string[];
  temperature_mode: "conservative" | "balanced" | "creative";
  confidence_threshold: number;
  dependencies: string[];
  compatible_with: string[];
  maintainer: string;
  contributors: string[];
}

// ─── Parsed Skill (full file) ─────────────────────────────────────────────────

export interface ParsedSkill {
  metadata: SkillMetadata;
  raw_content: string;       // The full .md file content
  file_path: string;         // Absolute path to the file
  is_archived: boolean;      // true if loaded from registry/archive/

  // Detected SDS component presence (true = section header found)
  components: {
    metadata: boolean;            // Component 1
    identity: boolean;           // Component 2
    knowledge_taxonomy: boolean; // Component 3
    capability_boundaries: boolean; // Component 4
    decision_engine: boolean;    // Component 5
    constraint_matrix: boolean;  // Component 6
    failure_mode_library: boolean; // Component 7
    quality_gates: boolean;      // Component 8
    output_templates: boolean;   // Component 9
    ethical_constraints: boolean; // Component 10
    safety_layer: boolean;       // Component 11
    collaboration_contract: boolean; // Component 12
    validation_record: boolean;  // Component 13
  };

  // Quick-access extracted fields
  collaboration_contract_raw: string; // YAML block under Component 12
  validation_record_raw: string;      // YAML block under Component 13
}

// ─── SDS Validation ───────────────────────────────────────────────────────────

export interface SDSValidationResult {
  valid: boolean;
  skill_name: string;
  missing_components: string[];
  warnings: string[];
}

export class SDSValidationError extends Error {
  constructor(
    public readonly skill_name: string,
    public readonly missing_components: string[]
  ) {
    super(
      `Skill '${skill_name}' is missing SDS components: ${missing_components.join(", ")}. ` +
      `Cannot activate an incomplete skill.`
    );
    this.name = "SDSValidationError";
  }
}

// ─── Skill Registry ───────────────────────────────────────────────────────────

export type SkillRegistry = Map<string, ParsedSkill>;

// ─── Session Context (for chain_skills) ──────────────────────────────────────

export interface SessionContext {
  session_id: string;
  workflow: string[];
  current_step: number;
  accumulated_output: string;       // Growing context string passed between skills
  constraints_carried: {
    regional_context: string[];
    compliance: string[];
    temperature_mode: string;
  };
}

// ─── Tool Output Helpers ──────────────────────────────────────────────────────

export interface SkillSummary {
  skill_name: string;
  display_name: string;
  version: string;
  tier: number;
  status: string;
  domain: string;
  compatible_with: string[];
  sds_valid: boolean;
}
