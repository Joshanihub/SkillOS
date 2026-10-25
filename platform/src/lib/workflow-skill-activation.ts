import { resolvePlatformSkillActivationSequence } from "./platform-skill-activation";
import type { SkillActivationDenial, SkillActivationSequenceResolution } from "./skill-activation-eligibility";

const PUBLICATION_EVIDENCE_UNAVAILABLE = new Set<SkillActivationDenial>([
  "database_unavailable",
  "database_metadata_invalid",
  "database_metadata_ambiguous",
  "artifact_unavailable",
  "artifact_invalid",
]);

export type WorkflowSkillActivationCheck =
  | { allowed: true; resolution: Extract<SkillActivationSequenceResolution, { allowed: true }> }
  | {
      allowed: false;
      status: 422 | 503;
      code: "WORKFLOW_STEP_NOT_EXECUTABLE" | "SKILL_PUBLICATION_UNVERIFIED";
      message: string;
      skillName: string;
      reason: SkillActivationDenial;
    };

export function readWorkflowSkillNames(definition: unknown): string[] | null {
  let value = definition;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const workflowDefinition = value as Record<string, unknown>;
  const hasStages = Object.prototype.hasOwnProperty.call(workflowDefinition, "stages");
  const hasSkills = Object.prototype.hasOwnProperty.call(workflowDefinition, "skills");
  const hasSteps = Object.prototype.hasOwnProperty.call(workflowDefinition, "steps");
  const hasSkillName = Object.prototype.hasOwnProperty.call(workflowDefinition, "skillName");
  let stageSkillNames: string[] | null = null;
  let skills: string[] | null = null;
  let steps: string[] | null = null;

  if (hasStages) {
    if (!Array.isArray(workflowDefinition.stages)) return null;
    const skillNames = workflowDefinition.stages.map((stage) =>
      stage && typeof stage === "object" && !Array.isArray(stage)
        ? (stage as Record<string, unknown>).skillName
        : undefined,
    );
    if (skillNames.length === 0 || !skillNames.every((skillName): skillName is string => typeof skillName === "string")) return null;
    stageSkillNames = skillNames;
  }

  if (hasSkills) {
    if (!Array.isArray(workflowDefinition.skills) || workflowDefinition.skills.length === 0
      || !workflowDefinition.skills.every((skillName): skillName is string => typeof skillName === "string")) return null;
    skills = workflowDefinition.skills;
  }

  if (hasSteps) {
    if (!Array.isArray(workflowDefinition.steps) || workflowDefinition.steps.length === 0
      || !workflowDefinition.steps.every((skillName): skillName is string => typeof skillName === "string")) return null;
    steps = workflowDefinition.steps;
  }

  const fullSequence = stageSkillNames ?? skills ?? steps;
  if (fullSequence) {
    if (skills && (fullSequence.length !== skills.length || fullSequence.some((skillName, index) => skillName !== skills[index]))) return null;
    if (steps && (fullSequence.length !== steps.length || fullSequence.some((skillName, index) => skillName !== steps[index]))) return null;
    if (hasSkillName && (typeof workflowDefinition.skillName !== "string" || workflowDefinition.skillName !== fullSequence[0])) return null;
    return fullSequence;
  }

  return hasSkillName && typeof workflowDefinition.skillName === "string" ? [workflowDefinition.skillName] : null;
}

export async function checkWorkflowSkillActivation(
  skillNames: readonly string[],
): Promise<WorkflowSkillActivationCheck> {
  const resolution = await resolvePlatformSkillActivationSequence(skillNames);
  if (resolution.allowed) return { allowed: true, resolution };

  if (PUBLICATION_EVIDENCE_UNAVAILABLE.has(resolution.reason)) {
    return {
      allowed: false,
      status: 503,
      code: "SKILL_PUBLICATION_UNVERIFIED",
      message: "Skill publication status could not be verified. No workflow operation was performed.",
      skillName: resolution.skillName,
      reason: resolution.reason,
    };
  }

  return {
    allowed: false,
    status: 422,
    code: "WORKFLOW_STEP_NOT_EXECUTABLE",
    message: "Every workflow step must reference a published skill with a verified registry artifact.",
    skillName: resolution.skillName,
    reason: resolution.reason,
  };
}
