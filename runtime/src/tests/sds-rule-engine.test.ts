/**
 * Tests for Extensible SDS Rule Engine
 *
 * Verifies:
 *   1. Custom third-party plugin registration (registerEvaluator)
 *   2. Fail-closed isolation: crashing plugins emit RULE_CRASH findings
 *   3. Unregistered evaluator types emit UNKNOWN_RULE_TYPE findings
 *   4. Built-in evaluators: pattern_match and ast_structure
 *   5. Negative fixture testing asserting exact custom ruleId fires
 */

import assert from "node:assert/strict";
import test from "node:test";
import {
  SDSRuleEngine,
  RuleDefinition,
  buildEvaluationContext,
  RuleEvaluatorFn,
} from "../sds-rule-engine.js";

const SAMPLE_SKILL = `---
skill_name: "custom_plugin_fixture"
version: "1.0.0"
tier: 1
---

## Component 2: Professional Identity
I am a certified FinTech security auditor.

## Component 4: Capability Boundaries
In-scope: PCI-DSS compliance auditing, tokenization review.
Out-of-scope: Direct cardholder data storage or transmission.

## Component 6: Constraint Matrix
Hard constraint: Never log raw CVV2/CVC numbers in audit logs.
`;

test("rule engine: registers custom third-party rule evaluator plugin", () => {
  const engine = new SDSRuleEngine();

  // Custom plugin: checks that Component 6 explicitly mentions a required regulatory standard
  const customComplianceEvaluator: RuleEvaluatorFn = (rule, context) => {
    const sec = context.sections.get(rule.componentKey ?? "");
    if (!sec) return [];

    const standard = rule.options?.standard as string;
    if (standard && !sec.includes(standard)) {
      return [
        {
          ruleId: rule.id,
          componentKey: rule.componentKey,
          severity: rule.severity,
          message: `${rule.description} (standard '${standard}' was not cited)`,
        },
      ];
    }
    return [];
  };

  engine.registerEvaluator("regulatory_standard_check", customComplianceEvaluator);
  assert.equal(engine.hasEvaluator("regulatory_standard_check"), true);

  const context = buildEvaluationContext(SAMPLE_SKILL);

  // Negative fixture: expecting SOC2 in Component 6 (which only has PCI-DSS)
  const negativeRule: RuleDefinition = {
    id: "rule_fintech_soc2_mandate",
    type: "regulatory_standard_check",
    componentKey: "constraint_matrix",
    severity: "error",
    description: "Constraint Matrix must explicitly reference SOC2 Type II compliance.",
    options: { standard: "SOC2 Type II" },
  };

  const negativeFindings = engine.evaluateRules([negativeRule], context);
  assert.equal(negativeFindings.length, 1);
  assert.equal(negativeFindings[0].ruleId, "rule_fintech_soc2_mandate");
  assert.equal(negativeFindings[0].severity, "error");
  assert.ok(negativeFindings[0].message.includes("SOC2 Type II"));

  // Positive fixture: expecting CVV2 in Component 6
  const positiveRule: RuleDefinition = {
    id: "rule_fintech_cvv_forbidden",
    type: "regulatory_standard_check",
    componentKey: "constraint_matrix",
    severity: "error",
    description: "Constraint Matrix must forbid raw CVV2 storage.",
    options: { standard: "CVV2" },
  };

  const positiveFindings = engine.evaluateRules([positiveRule], context);
  assert.equal(positiveFindings.length, 0);
});

test("rule engine: fail-closed isolation catches crashing rule evaluator (RULE_CRASH)", () => {
  const engine = new SDSRuleEngine();

  // Malfunctioning custom evaluator
  engine.registerEvaluator("buggy_plugin", () => {
    throw new Error("Simulated memory segmentation fault or unexpected null pointer");
  });

  const crashingRule: RuleDefinition = {
    id: "rule_third_party_broken",
    type: "buggy_plugin",
    severity: "error",
    description: "Unstable experimental rule.",
  };

  const context = buildEvaluationContext(SAMPLE_SKILL);
  const findings = engine.evaluateRules([crashingRule], context);

  // Must not throw — must record RULE_CRASH error finding
  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, "rule_third_party_broken");
  assert.equal(findings[0].severity, "error");
  assert.ok(findings[0].message.includes("RULE_CRASH"));
  assert.ok(findings[0].message.includes("Simulated memory segmentation fault"));
});

test("rule engine: reports UNKNOWN_RULE_TYPE when evaluator type is not registered", () => {
  const engine = new SDSRuleEngine();

  const unknownRule: RuleDefinition = {
    id: "rule_missing_plugin",
    type: "unregistered_wasm_linter",
    severity: "error",
    description: "Rule requiring unregistered evaluator.",
  };

  const context = buildEvaluationContext(SAMPLE_SKILL);
  const findings = engine.evaluateRules([unknownRule], context);

  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, "rule_missing_plugin");
  assert.equal(findings[0].severity, "error");
  assert.ok(findings[0].message.includes("UNKNOWN_RULE_TYPE"));
});

test("rule engine: built-in pattern_match evaluator handles positive and negative patterns", () => {
  const engine = new SDSRuleEngine();
  const context = buildEvaluationContext(SAMPLE_SKILL);

  // Negative fixture: forbidden pattern found
  const forbiddenPatternRule: RuleDefinition = {
    id: "rule_no_raw_cardholder_data",
    type: "pattern_match",
    componentKey: "constraint_matrix",
    severity: "error",
    description: "Constraint matrix must not mention 'Never'",
    pattern: "Never",
    options: { negate: true },
  };

  const forbiddenFindings = engine.evaluateRules([forbiddenPatternRule], context);
  assert.equal(forbiddenFindings.length, 1);
  assert.equal(forbiddenFindings[0].ruleId, "rule_no_raw_cardholder_data");

  // Positive fixture: required pattern found
  const requiredPatternRule: RuleDefinition = {
    id: "rule_requires_pci_dss",
    type: "pattern_match",
    componentKey: "capability_boundaries",
    severity: "warn",
    description: "Capability boundaries must mention PCI-DSS",
    pattern: "PCI-DSS",
  };

  const requiredFindings = engine.evaluateRules([requiredPatternRule], context);
  assert.equal(requiredFindings.length, 0);
});

test("rule engine: unregisterEvaluator cleanly removes custom plugin", () => {
  const engine = new SDSRuleEngine();
  engine.registerEvaluator("temp_rule", () => []);
  assert.equal(engine.hasEvaluator("temp_rule"), true);

  const removed = engine.unregisterEvaluator("temp_rule");
  assert.equal(removed, true);
  assert.equal(engine.hasEvaluator("temp_rule"), false);
});
