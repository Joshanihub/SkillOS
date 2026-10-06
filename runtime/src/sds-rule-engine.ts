/**
 * SkillOS Labs Inc MCP Runtime — SDS Extensible Rule Engine
 *
 * Provides a pluggable, isolated rule evaluation architecture for SDS specifications,
 * in-repo evaluators, and third-party custom rule plugins.
 *
 * Architectural Guarantees:
 *   1. Fail-closed Isolation: Every rule evaluation executes in try/catch. Crashing
 *      evaluators emit a RULE_CRASH error finding rather than crashing host execution.
 *   2. Extensibility: Evaluators are registered pure functions. Third parties can register
 *      custom evaluators (JSONSchema, AST linters, domain heuristics) via registerRuleEvaluator.
 *   3. Determinism: Same skill content + same rules = identical findings. No external network/LLM calls.
 *   4. Zero dynamic code: No eval() or new Function(). All custom rules must be registered evaluators.
 */

import { ParsedSkill } from "./types.js";
import { WARN_RULES, SDS_COMPONENT_HEADERS, COMPONENT_LABELS } from "./sds-spec-generated.js";

// ─── Interfaces & Types ───────────────────────────────────────────────────────

export interface SDSRuleFinding {
  ruleId: string;
  componentKey?: string;
  componentLabel?: string;
  severity: "error" | "warn" | "info";
  message: string;
  actualCount?: number;
  expectedCount?: number;
  line?: number;
}

export interface RuleDefinition {
  id: string;
  type: string;
  componentKey?: string;
  componentLabel?: string;
  severity: "error" | "warn" | "info";
  description: string;
  count?: number;
  marker?: string;
  pattern?: string;
  schema?: Record<string, unknown>;
  options?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface RuleEvaluationContext {
  rawContent: string;
  sections: Map<string, string>;
  parsedSkill?: ParsedSkill;
}

export type RuleEvaluatorFn = (
  rule: RuleDefinition,
  context: RuleEvaluationContext
) => SDSRuleFinding[] | Promise<SDSRuleFinding[]>;

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function extractSection(content: string, rx: RegExp): string {
  const match = content.match(rx);
  if (!match || match.index === undefined) return "";
  const start = match.index;
  const rest = content.slice(start + match[0].length);
  const nextHeading = rest.search(/^## /m);
  if (nextHeading === -1) return content.slice(start);
  return content.slice(start, start + match[0].length + nextHeading);
}

export function buildEvaluationContext(
  rawContent: string,
  parsedSkill?: ParsedSkill
): RuleEvaluationContext {
  const sections = new Map<string, string>();
  for (const [key, rx] of Object.entries(SDS_COMPONENT_HEADERS)) {
    const sec = extractSection(rawContent, rx);
    if (sec) {
      sections.set(key, sec);
    }
  }
  return { rawContent, sections, parsedSkill };
}

// ─── Built-in Evaluators ──────────────────────────────────────────────────────

/**
 * Built-in evaluator: 'min_items'
 * Verifies that a section contains at least `count` items denoted by `marker`.
 */
export const minItemsEvaluator: RuleEvaluatorFn = (rule, context) => {
  const findings: SDSRuleFinding[] = [];
  if (!rule.componentKey) return findings;

  const section = context.sections.get(rule.componentKey);
  if (!section) return findings; // Missing component handled by validateSDS

  if (rule.marker && typeof rule.count === "number") {
    const escapedMarker = rule.marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const markerRx = new RegExp(escapedMarker, "g");
    const matches = section.match(markerRx);
    const count = matches ? matches.length : 0;

    if (count < rule.count) {
      findings.push({
        ruleId: rule.id,
        componentKey: rule.componentKey,
        componentLabel: rule.componentLabel,
        severity: rule.severity,
        message: `${rule.description} (found ${count}, expected at least ${rule.count})`,
        actualCount: count,
        expectedCount: rule.count,
      });
    }
  }
  return findings;
};

/**
 * Built-in evaluator: 'pattern_match'
 * Verifies that a target section matches (or does not match) a specified regex pattern.
 */
export const patternMatchEvaluator: RuleEvaluatorFn = (rule, context) => {
  const findings: SDSRuleFinding[] = [];
  if (!rule.pattern) return findings;

  const targetText = rule.componentKey
    ? context.sections.get(rule.componentKey) ?? ""
    : context.rawContent;

  if (rule.componentKey && !context.sections.has(rule.componentKey)) {
    return findings;
  }

  const flags = typeof rule.options?.flags === "string" ? rule.options.flags : "m";
  const rx = new RegExp(rule.pattern, flags);
  const shouldMatch = rule.options?.negate !== true;
  const isMatch = rx.test(targetText);

  if (shouldMatch && !isMatch) {
    findings.push({
      ruleId: rule.id,
      componentKey: rule.componentKey,
      componentLabel: rule.componentLabel,
      severity: rule.severity,
      message: `${rule.description} (pattern /${rule.pattern}/ not matched)`,
    });
  } else if (!shouldMatch && isMatch) {
    findings.push({
      ruleId: rule.id,
      componentKey: rule.componentKey,
      componentLabel: rule.componentLabel,
      severity: rule.severity,
      message: `${rule.description} (forbidden pattern /${rule.pattern}/ matched)`,
    });
  }

  return findings;
};

/**
 * Built-in evaluator: 'ast_structure'
 * Validates markdown structural elements such as required subheadings (###) or code blocks.
 */
export const astStructureEvaluator: RuleEvaluatorFn = (rule, context) => {
  const findings: SDSRuleFinding[] = [];
  if (!rule.componentKey) return findings;

  const section = context.sections.get(rule.componentKey);
  if (!section) return findings;

  const requiredHeadings = rule.options?.required_subheadings as string[] | undefined;
  if (Array.isArray(requiredHeadings)) {
    for (const sub of requiredHeadings) {
      const rx = new RegExp(`^###\\s+.*${sub.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "im");
      if (!rx.test(section)) {
        findings.push({
          ruleId: rule.id,
          componentKey: rule.componentKey,
          componentLabel: rule.componentLabel,
          severity: rule.severity,
          message: `${rule.description} (missing required subsection: '### ${sub}')`,
        });
      }
    }
  }

  return findings;
};

// ─── Rule Engine Registry Class ───────────────────────────────────────────────

export class SDSRuleEngine {
  private evaluators = new Map<string, RuleEvaluatorFn>();

  constructor() {
    // Register standard built-in evaluators
    this.registerEvaluator("min_items", minItemsEvaluator);
    this.registerEvaluator("pattern_match", patternMatchEvaluator);
    this.registerEvaluator("ast_structure", astStructureEvaluator);
  }

  /**
   * Registers a named rule evaluator function.
   * Enables third-party plugins and domain-specific validators.
   */
  public registerEvaluator(type: string, evaluator: RuleEvaluatorFn): void {
    if (typeof type !== "string" || !type.trim()) {
      throw new Error("Evaluator type must be a non-empty string");
    }
    if (typeof evaluator !== "function") {
      throw new Error(`Evaluator for '${type}' must be a function`);
    }
    this.evaluators.set(type, evaluator);
  }

  /**
   * Unregisters a named evaluator.
   */
  public unregisterEvaluator(type: string): boolean {
    return this.evaluators.delete(type);
  }

  /**
   * Checks whether an evaluator for a type is registered.
   */
  public hasEvaluator(type: string): boolean {
    return this.evaluators.has(type);
  }

  /**
   * Evaluates a set of rules against skill content.
   * Fail-closed: if an evaluator throws, it records a RULE_CRASH finding.
   */
  public evaluateRules(
    rules: readonly RuleDefinition[],
    context: RuleEvaluationContext
  ): SDSRuleFinding[] {
    const allFindings: SDSRuleFinding[] = [];

    for (const rule of rules) {
      const evaluator = this.evaluators.get(rule.type);
      if (!evaluator) {
        allFindings.push({
          ruleId: rule.id,
          componentKey: rule.componentKey,
          componentLabel: rule.componentLabel,
          severity: "error",
          message: `UNKNOWN_RULE_TYPE: No evaluator registered for rule type '${rule.type}' on rule '${rule.id}'.`,
        });
        continue;
      }

      try {
        const result = evaluator(rule, context);
        if (Array.isArray(result)) {
          allFindings.push(...result);
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        allFindings.push({
          ruleId: rule.id,
          componentKey: rule.componentKey,
          componentLabel: rule.componentLabel,
          severity: "error",
          message: `RULE_CRASH: Rule '${rule.id}' threw an unhandled exception: ${message}`,
        });
      }
    }

    return allFindings;
  }
}

// Global default singleton instance
export const defaultRuleEngine = new SDSRuleEngine();

/**
 * Canonical evaluateSDSRules entry point.
 * Preserves exact signature and return format while leveraging the extensible engine.
 */
export function evaluateSDSRules(
  rawContent: string,
  customRules?: readonly RuleDefinition[],
  engine: SDSRuleEngine = defaultRuleEngine
): SDSRuleFinding[] {
  const rulesToRun: readonly RuleDefinition[] = customRules && customRules.length > 0
    ? customRules
    : WARN_RULES.map((r) => ({
        id: r.ruleId,
        type: r.type,
        componentKey: r.componentKey,
        componentLabel: r.componentLabel,
        severity: "warn" as const,
        description: r.description,
        count: r.count,
        marker: r.marker,
      }));

  const context = buildEvaluationContext(rawContent);
  return engine.evaluateRules(rulesToRun, context);
}
