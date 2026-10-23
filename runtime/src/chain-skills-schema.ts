import { z } from "zod";

export const MIN_CHAIN_SKILL_COUNT = 2;
export const MAX_CHAIN_SKILL_COUNT = 10;
export const MAX_CHAIN_SKILL_NAME_LENGTH = 128;
export const MAX_CHAIN_CONTEXT_LENGTH = 12_000;
export const MAX_CHAIN_PERMISSION_SCOPE_COUNT = 50;
export const MAX_CHAIN_PERMISSION_SCOPE_LENGTH = 200;
export const MAX_CHAIN_HANDOFF_CONSTRAINT_COUNT = 20;
export const MAX_CHAIN_HANDOFF_CONSTRAINT_LENGTH = 1_000;

export const chainSkillsInputSchema = {
  workflow: z.array(z.string().max(MAX_CHAIN_SKILL_NAME_LENGTH)).max(MAX_CHAIN_SKILL_COUNT).min(MIN_CHAIN_SKILL_COUNT).describe(
    `Ordered list of ${MIN_CHAIN_SKILL_COUNT} to ${MAX_CHAIN_SKILL_COUNT} skill_names to activate in sequence. E.g. ['software_architect', 'backend_specialist', 'database_specialist']`
  ),
  initial_context: z.string().max(MAX_CHAIN_CONTEXT_LENGTH).describe(
    `The user's request or project description included as the initial context; maximum ${MAX_CHAIN_CONTEXT_LENGTH} characters.`
  ),
  temperature_override: z.enum(["conservative", "balanced", "creative"]).optional().describe(
    "Apply the same temperature mode to all skills in the chain."
  ),
  api_key: z.string().optional().describe(
    "SkillOS Labs Inc platform API key (sk-os_...). Required if any skill in the workflow is premium or enterprise-only."
  ),
  permission_scope: z.array(z.string().max(MAX_CHAIN_PERMISSION_SCOPE_LENGTH)).max(MAX_CHAIN_PERMISSION_SCOPE_COUNT).optional().describe(
    `Permission scopes propagated across the chain; at most ${MAX_CHAIN_PERMISSION_SCOPE_COUNT}, each up to ${MAX_CHAIN_PERMISSION_SCOPE_LENGTH} characters (e.g. ['read:only', 'env:staging']).`
  ),
  handoff_constraints: z.array(z.string().max(MAX_CHAIN_HANDOFF_CONSTRAINT_LENGTH)).max(MAX_CHAIN_HANDOFF_CONSTRAINT_COUNT).optional().describe(
    `Mandatory constraints and contracts passed between skill transitions; at most ${MAX_CHAIN_HANDOFF_CONSTRAINT_COUNT}, each up to ${MAX_CHAIN_HANDOFF_CONSTRAINT_LENGTH} characters.`
  ),
};
