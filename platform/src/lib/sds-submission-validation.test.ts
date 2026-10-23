import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildStudioSdsArtifact,
  validateExternalSdsMarkdown,
  validateStudioSdsComponents,
  type StudioSdsValidationInput,
} from "./sds-submission-validation";

const sectionHeadings = [
  "## Component 2: Professional Identity",
  "## Component 3: Knowledge Taxonomy",
  "## Component 4: Capability Boundaries",
  "## Component 5: Decision Engine",
  "## Component 6: Constraint Matrix",
  "## Component 7: Failure Mode Library",
  "## Component 8: Quality Gates",
  "## Component 9: Output Templates",
  "## Component 10: Ethical Constraint Layer",
  "## Component 11: Safety Layer",
  "## Component 12: Collaboration Contract",
  "## Component 13: Validation Record",
];

function makeValidMarkdown(): string {
  const frontmatter = [
    "---",
    "skill_name: audit_specialist",
    "display_name: Audit Specialist",
    "version: 1.2.3",
    "tier: 2",
    "domain: Software assurance",
    "---",
  ].join("\n");
  const body = sectionHeadings.map((heading) => `${heading}\nDescribe the operating scope, failure conditions, checks, and recovery steps for this component.`).join("\n\n");
  return `${frontmatter}\n\n${body}`;
}

function makeValidStudioComponents(): StudioSdsValidationInput & { skillName: string; displayName: string } {
  return {
    skillName: "audit_specialist",
    displayName: "Audit Specialist",
    metadata: [
      "skill_name: audit_specialist",
      "display_name: Audit Specialist",
      "version: 1.2.3",
      "tier: 2",
      "domain: Software assurance",
    ].join("\n"),
    professional_identity: "Defines the intended role, scope, limits, and operating environment for this skill.",
    knowledge_taxonomy: "Maps domain topics, subdomains, sources, and the boundaries where the skill must defer.",
    capability_boundaries: "Lists allowed operations, prohibited operations, approval needs, and human escalation paths.",
    decision_engine: "Explains how evidence, uncertainty, constraints, and competing objectives shape each decision.",
    constraint_matrix: "Enumerates requirements and hard limits that must be checked before a consequential action.",
    failure_modes: "Identifies common failures with detection signals, mitigation steps, and recovery actions.",
    quality_gates: "Defines review checks, acceptance thresholds, and conditions that make output inconclusive.",
    output_templates: "Provides named output formats and explains which audience and decisions each one supports.",
    ethical_constraints: "Defines consent, fairness, privacy, and accountability constraints for the skill's domain.",
    safety_layer: "Sets risk-based stop conditions, escalation requirements, and safe handling of uncertainty.",
    collaboration_contract: "Clarifies tool use, handoffs, approval boundaries, and information required from the user.",
    validation_record: "Records reproducible scenarios, expected outcomes, failure cases, and the reviewer decision.",
  };
}

describe("SDS submission validation", () => {
  it("accepts valid metadata and all thirteen substantive components", () => {
    const validation = validateExternalSdsMarkdown(makeValidMarkdown());
    assert.equal(validation.report.valid, true);
    assert.equal(validation.report.componentsVerified, 13);
    assert.equal(validation.report.missingComponents.length, 0);
    assert.equal(validation.metadata?.skillName, "audit_specialist");
    assert.equal(validation.report.warnings.length, 2, "warn-only recommendations must be reported without blocking");
  });

  it("rejects absent or malformed component metadata instead of supplying defaults", () => {
    const validation = validateExternalSdsMarkdown("# skill\n\nA body without required YAML metadata or component headings.");
    assert.equal(validation.report.valid, false);
    assert.equal(validation.metadata, null);
    assert.ok(validation.report.metadataErrors.length > 0);
    assert.equal(validation.report.componentsVerified, 0);
  });

  it("rejects invalid semantic version and tier values", () => {
    const invalidMetadata = makeValidMarkdown().replace("version: 1.2.3", "version: 1.2").replace("tier: 2", "tier: 2abc");
    const validation = validateExternalSdsMarkdown(invalidMetadata);
    assert.equal(validation.report.valid, false);
    assert.equal(validation.metadata, null);
    assert.equal(validation.report.metadataErrors.length, 2);
  });

  it("accepts existing lowercase hyphenated registry identifiers without silently normalizing case", () => {
    const hyphenated = validateExternalSdsMarkdown(makeValidMarkdown().replace("audit_specialist", "audit-specialist"));
    assert.equal(hyphenated.report.valid, true);
    assert.equal(hyphenated.metadata?.skillName, "audit-specialist");

    const mixedCase = validateExternalSdsMarkdown(makeValidMarkdown().replace("audit_specialist", "Audit_specialist"));
    assert.equal(mixedCase.report.valid, false);
    assert.ok(mixedCase.report.metadataErrors.some((error) => error.includes("lowercase registry identifier")));
  });

  it("returns a structured error for malformed YAML instead of throwing", () => {
    const validation = validateExternalSdsMarkdown("---\nskill_name: [broken\n---\n# malformed");
    assert.equal(validation.error, "Invalid YAML frontmatter.");
    assert.equal(validation.metadata, null);
    assert.ok(validation.report.metadataErrors.includes("YAML frontmatter could not be parsed."));
  });

  it("rejects duplicate and hollow sections even when all headings exist", () => {
    const duplicated = `${makeValidMarkdown()}\n\n${sectionHeadings[0]}\nTODO`;
    const duplicateValidation = validateExternalSdsMarkdown(duplicated);
    assert.equal(duplicateValidation.report.valid, false);
    assert.deepEqual(duplicateValidation.report.duplicateComponents, ["Component 2 — Professional Identity"]);

    const hollow = makeValidMarkdown().replace(
      "Describe the operating scope, failure conditions, checks, and recovery steps for this component.",
      "TODO",
    );
    const hollowValidation = validateExternalSdsMarkdown(hollow);
    assert.equal(hollowValidation.report.valid, false);
    assert.deepEqual(hollowValidation.report.hollowComponents, ["Component 2 — Professional Identity"]);
  });

  it("requires all Studio fields to have substantive draft content", () => {
    const studioComponents: StudioSdsValidationInput = {
      metadata: "---\nskill_name: audit_specialist\nversion: 1.2.3\n---",
      professional_identity: "Defines the intended role, scope, limits, and operating environment for this skill.",
      knowledge_taxonomy: "Maps domain topics, subdomains, sources, and the boundaries where the skill must defer.",
      capability_boundaries: "Lists allowed operations, prohibited operations, approval needs, and human escalation paths.",
      decision_engine: "Explains how evidence, uncertainty, constraints, and competing objectives shape each decision.",
      constraint_matrix: "Enumerates requirements and hard limits that must be checked before a consequential action.",
      failure_modes: "Identifies common failures with detection signals, mitigation steps, and recovery actions.",
      quality_gates: "Defines review checks, acceptance thresholds, and conditions that make output inconclusive.",
      output_templates: "Provides named output formats and explains which audience and decisions each one supports.",
      ethical_constraints: "Defines consent, fairness, privacy, and accountability constraints for the skill's domain.",
      safety_layer: "Sets risk-based stop conditions, escalation requirements, and safe handling of uncertainty.",
      collaboration_contract: "Clarifies tool use, handoffs, approval boundaries, and information required from the user.",
      validation_record: "Records reproducible scenarios, expected outcomes, failure cases, and the reviewer decision.",
    };
    const initialReport = validateStudioSdsComponents(studioComponents);
    assert.equal(initialReport.valid, true);
    assert.equal(initialReport.warnings.length, 2);

    const withRecommendedCounts: StudioSdsValidationInput = {
      ...studioComponents,
      failure_modes: Array.from({ length: 15 }, (_, index) => `- **Failure ${index + 1}:** detection and recovery`).join("\n"),
      validation_record: Array.from({ length: 3 }, (_, index) => `**Scenario ${index + 1}:** reproducible check and expected result`).join("\n"),
    };
    assert.deepEqual(validateStudioSdsComponents(withRecommendedCounts).warnings, []);

    studioComponents.validation_record = "TBD";
    assert.equal(validateStudioSdsComponents(studioComponents).valid, false);
  });

  it("composes and validates the exact Studio artifact from the reviewed fields", () => {
    const built = buildStudioSdsArtifact(makeValidStudioComponents());
    assert.ok(built.artifact);
    assert.equal(built.report.valid, true);
    assert.equal(built.report.componentsVerified, 13);
    assert.equal(built.metadata?.skillName, "audit_specialist");
    const reparsed = validateExternalSdsMarkdown(built.artifact!);
    assert.equal(reparsed.report.valid, true);
    assert.equal(reparsed.metadata?.displayName, "Audit Specialist");
    assert.match(built.artifact!, /skill_name: audit_specialist/);
    assert.match(built.artifact!, /## Component 13 — Validation Record/);
  });

  it("does not create a publishable artifact when metadata is malformed or mismatches the Studio identity", () => {
    const validComponents = makeValidStudioComponents();
    const malformed = buildStudioSdsArtifact({ ...validComponents, metadata: "skill_name: [broken" });
    assert.equal(malformed.artifact, null);
    assert.equal(malformed.report.valid, false);

    const mismatch = buildStudioSdsArtifact({
      ...validComponents,
      metadata: validComponents.metadata.replace("skill_name: audit_specialist", "skill_name: different_skill"),
    });
    assert.equal(mismatch.artifact, null);
    assert.ok(mismatch.report.metadataErrors.some((message) => message.includes("must match the Studio skill name")));
  });
});
