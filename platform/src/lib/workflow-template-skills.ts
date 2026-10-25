export interface WorkflowSkillOption {
  skillName: string;
  displayName: string;
  tier: number;
  domain: string;
}

export interface WorkflowTemplateStage {
  id: string;
  skillName: string;
  purpose: string;
  tier: number;
  status: "idle";
  dependsOn: string[];
}

export type WorkflowTemplateKey = "issue" | "research" | "review";

export interface WorkflowTemplateDefinition {
  title: string;
  trigger: string;
  triggerType: "github_issue" | "research_request" | "pull_request";
  skill: string;
  outcome: string;
  stages: WorkflowTemplateStage[];
  available: boolean;
  missingRoles: string[];
}

interface TemplateStageSpec {
  id: string;
  role: string;
  preferredSkillNames: readonly string[];
  purpose: string;
}

interface TemplateSpec {
  title: string;
  trigger: string;
  triggerType: WorkflowTemplateDefinition["triggerType"];
  outcome: string;
  stages: readonly TemplateStageSpec[];
}

const TEMPLATE_SPECS: Record<WorkflowTemplateKey, TemplateSpec> = {
  issue: {
    title: "Triage GitHub issues",
    trigger: "New GitHub issue",
    triggerType: "github_issue",
    outcome: "Prepare an issue-triage draft for review",
    stages: [
      {
        id: "issue-stage-1",
        role: "issue triage",
        preferredSkillNames: ["judgment-engine", "industry-analyst", "fact-checker"],
        purpose: "Extract stack traces, reproduction environment, and label severity",
      },
      {
        id: "issue-stage-2",
        role: "security review",
        preferredSkillNames: ["cybersecurity-specialist", "security-principles"],
        purpose: "Scan issue body and logs for credential leakage, tokens, and CVE vectors",
      },
      {
        id: "issue-stage-3",
        role: "architecture review",
        preferredSkillNames: ["software_architect", "software-architect"],
        purpose: "Synthesize triage diagnosis, pinpoint subsystems, and propose remediation plan",
      },
    ],
  },
  research: {
    title: "Research with receipts",
    trigger: "New research request",
    triggerType: "research_request",
    outcome: "Prepare cited research findings for review",
    stages: [
      {
        id: "research-stage-1",
        role: "claim verification",
        preferredSkillNames: ["fact-checker", "fact_checker"],
        purpose: "Extract atomic claims and query authoritative primary registries",
      },
      {
        id: "research-stage-2",
        role: "grounding review",
        preferredSkillNames: ["hallucination_guard", "hallucination-guard"],
        purpose: "Cross-reference grounding citations and compute evidence verification hashes",
      },
      {
        id: "research-stage-3",
        role: "governance review",
        preferredSkillNames: ["judgment-engine", "legal-specialist", "legal_specialist"],
        purpose: "Validate regulatory alignment and format citations into cited research brief",
      },
    ],
  },
  review: {
    title: "Ship-ready review",
    trigger: "Pull request opened",
    triggerType: "pull_request",
    outcome: "Prepare a risk-ranked review draft",
    stages: [
      {
        id: "review-stage-1",
        role: "security review",
        preferredSkillNames: ["cybersecurity-specialist", "security-principles"],
        purpose: "Scan PR diff for injection vectors, permission escalations, and dependencies",
      },
      {
        id: "review-stage-2",
        role: "grounding review",
        preferredSkillNames: ["hallucination_guard", "hallucination-guard"],
        purpose: "Verify invariant tests and audit mock assertions against real interfaces",
      },
      {
        id: "review-stage-3",
        role: "architecture review",
        preferredSkillNames: ["software_architect", "software-architect"],
        purpose: "Inspect state boundaries, evaluate breaking changes, and rank merge risk",
      },
    ],
  },
};

/** Normalize equivalent registry spellings without changing the persisted identifier. */
export function normalizeWorkflowSkillName(skillName: string): string {
  return skillName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/** Resolve a preferred role to the canonical identifier returned by the registry. */
export function resolveWorkflowSkill(
  preferredSkillNames: readonly string[],
  options: readonly WorkflowSkillOption[],
): WorkflowSkillOption | null {
  for (const preferredSkillName of preferredSkillNames) {
    const preferredNormalized = normalizeWorkflowSkillName(preferredSkillName);
    const match = options.find((option) =>
      option.skillName.trim() === preferredSkillName.trim()
      || normalizeWorkflowSkillName(option.skillName) === preferredNormalized,
    );
    if (match) return match;
  }
  return null;
}

/** Find a canonical option for a persisted or user-entered identifier. */
export function findWorkflowSkillOption(
  skillName: string,
  options: readonly WorkflowSkillOption[],
): WorkflowSkillOption | null {
  return resolveWorkflowSkill([skillName], options);
}

/** Choose a safe initial skill for the custom builder from the live catalog. */
export function getDefaultWorkflowSkill(options: readonly WorkflowSkillOption[]): WorkflowSkillOption | null {
  return resolveWorkflowSkill(["software_architect", "software-architect", "systems-thinking"], options) ?? options[0] ?? null;
}

/** Build starter workflows from the current verified catalog. Missing roles stay unavailable. */
export function buildWorkflowTemplates(
  options: readonly WorkflowSkillOption[],
): Record<WorkflowTemplateKey, WorkflowTemplateDefinition> {
  const templates = {} as Record<WorkflowTemplateKey, WorkflowTemplateDefinition>;
  for (const [key, spec] of Object.entries(TEMPLATE_SPECS) as Array<[WorkflowTemplateKey, TemplateSpec]>) {
    const missingRoles: string[] = [];
    const stages = spec.stages.flatMap((stageSpec): WorkflowTemplateStage[] => {
      const skill = resolveWorkflowSkill(stageSpec.preferredSkillNames, options);
      if (!skill) {
        missingRoles.push(stageSpec.role);
        return [];
      }
      return [{
        id: stageSpec.id,
        skillName: skill.skillName,
        purpose: stageSpec.purpose,
        tier: skill.tier,
        status: "idle",
        dependsOn: [],
      }];
    });
    templates[key] = {
      title: spec.title,
      trigger: spec.trigger,
      triggerType: spec.triggerType,
      skill: stages[0]?.skillName ?? "",
      outcome: spec.outcome,
      stages,
      available: missingRoles.length === 0 && stages.length === spec.stages.length,
      missingRoles,
    };
  }
  return templates;
}
