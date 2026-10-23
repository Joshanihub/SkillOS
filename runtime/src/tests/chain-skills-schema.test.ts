import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import {
  chainSkillsInputSchema,
  MAX_CHAIN_CONTEXT_LENGTH,
  MAX_CHAIN_HANDOFF_CONSTRAINT_COUNT,
  MAX_CHAIN_PERMISSION_SCOPE_COUNT,
  MAX_CHAIN_SKILL_COUNT,
  MAX_CHAIN_SKILL_NAME_LENGTH,
  MIN_CHAIN_SKILL_COUNT,
} from "../chain-skills-schema.js";

const parsedChainSkillsInputSchema = z.object(chainSkillsInputSchema);

test("chain_skills accepts the workflow size boundary and rejects an extra skill", () => {
  const boundedWorkflow = {
    workflow: Array.from({ length: MAX_CHAIN_SKILL_COUNT }, () => "software_architect"),
    initial_context: "Build and verify a safe workflow.",
  };
  assert.equal(parsedChainSkillsInputSchema.safeParse(boundedWorkflow).success, true);
  assert.equal(parsedChainSkillsInputSchema.safeParse({
    ...boundedWorkflow,
    workflow: [...boundedWorkflow.workflow, "backend_specialist"],
  }).success, false);
  assert.equal(parsedChainSkillsInputSchema.safeParse({
    ...boundedWorkflow,
    workflow: boundedWorkflow.workflow.slice(0, MIN_CHAIN_SKILL_COUNT - 1),
  }).success, false);
  assert.equal(parsedChainSkillsInputSchema.safeParse({
    ...boundedWorkflow,
    workflow: ["x".repeat(MAX_CHAIN_SKILL_NAME_LENGTH + 1), ...boundedWorkflow.workflow.slice(1)],
  }).success, false);
});

test("chain_skills bounds context and optional handoff lists", () => {
  const validInput = {
    workflow: ["software_architect", "backend_specialist"],
    initial_context: "x".repeat(MAX_CHAIN_CONTEXT_LENGTH),
    permission_scope: Array.from({ length: MAX_CHAIN_PERMISSION_SCOPE_COUNT }, () => "read:only"),
    handoff_constraints: Array.from({ length: MAX_CHAIN_HANDOFF_CONSTRAINT_COUNT }, () => "Follow the approved scope."),
  };
  assert.equal(parsedChainSkillsInputSchema.safeParse(validInput).success, true);
  assert.equal(parsedChainSkillsInputSchema.safeParse({
    ...validInput,
    initial_context: `${validInput.initial_context}x`,
  }).success, false);
  assert.equal(parsedChainSkillsInputSchema.safeParse({
    ...validInput,
    handoff_constraints: [...validInput.handoff_constraints, "One more constraint."],
  }).success, false);
});
