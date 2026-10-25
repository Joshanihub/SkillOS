import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildWorkflowTemplates,
  findWorkflowSkillOption,
  normalizeWorkflowSkillName,
  resolveWorkflowSkill,
  type WorkflowSkillOption,
} from "./workflow-template-skills";

const registryOptions: WorkflowSkillOption[] = [
  { skillName: "judgment-engine", displayName: "Judgment Engine", tier: 4, domain: "Governance" },
  { skillName: "cybersecurity-specialist", displayName: "Cybersecurity Specialist", tier: 1, domain: "Security" },
  { skillName: "software_architect", displayName: "Software Architect", tier: 0, domain: "Systems" },
  { skillName: "fact-checker", displayName: "Fact-Checker", tier: 3, domain: "Verification" },
  { skillName: "hallucination_guard", displayName: "Hallucination Guard", tier: 0, domain: "AI Safety" },
  { skillName: "legal-specialist", displayName: "Legal Specialist", tier: 1, domain: "Legal" },
];

test("normalizes hyphen, underscore, and display spacing aliases", () => {
  assert.equal(normalizeWorkflowSkillName("fact-checker"), "fact_checker");
  assert.equal(normalizeWorkflowSkillName("  Fact Checker  "), "fact_checker");
});

test("resolves the canonical registry identifier while accepting aliases", () => {
  const resolved = resolveWorkflowSkill(["fact_checker"], registryOptions);
  assert.equal(resolved?.skillName, "fact-checker");
  assert.equal(findWorkflowSkillOption("software-architect", registryOptions)?.skillName, "software_architect");
});

test("starter templates contain only live catalog identifiers", () => {
  const templates = buildWorkflowTemplates(registryOptions);
  for (const template of Object.values(templates)) {
    assert.equal(template.available, true);
    assert.equal(template.missingRoles.length, 0);
    for (const stage of template.stages) {
      assert.ok(registryOptions.some((option) => option.skillName === stage.skillName));
    }
  }
});

test("missing registry evidence disables a template instead of inventing a skill", () => {
  const templates = buildWorkflowTemplates(registryOptions.filter((option) => !["judgment-engine", "legal-specialist"].includes(option.skillName)));
  assert.equal(templates.research.available, false);
  assert.deepEqual(templates.research.missingRoles, ["governance review"]);
  assert.ok(templates.research.stages.every((stage) => stage.skillName !== "compliance_officer"));
});

