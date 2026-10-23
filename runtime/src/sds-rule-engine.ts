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
 *      custom evaluators (JSONSchema, AST linters, domain heuristics) via registerEvaluator.
 *   3. Sandbox Execution: Untrusted third-party scripts can execute within isolated worker
 *      threads with hard CPU timeouts (RULE_TIMEOUT) and V8 heap limits (RULE_OOM).
 *   4. Determinism: Same skill content + same rules = identical findings. No external network/LLM calls.
 *   5. Zero dynamic code in main process: No eval() or new Function(). All custom rules must be
 *      registered evaluators or executed within the isolated sandbox worker.
 */

import { ParsedSkill } from "./types.js";
import { WARN_RULES, SDS_COMPONENT_HEADERS, COMPONENT_LABELS } from "./sds-spec-generated.js";
import {
  executeInWorkerThread,
  createSandboxedEvaluator,
  createPooledSandboxEvaluator,
  createDistributedSandboxEvaluator,
  createUnifiedSandboxEvaluator,
  WarmSandboxPool,
  DistributedSandboxClient,
  UnifiedSandboxDispatcher,
  getDefaultSandboxPool,
  shutdownDefaultSandboxPool,
  type SandboxResourceLimits,
  type SandboxedScriptOptions,
  type SandboxPoolOptions,
  type PoolStats,
  type DistributedSandboxOptions,
  type DistributedSandboxStats,
  type RemoteHealthResult,
  type UnifiedSandboxOptions,
} from "./sds-sandbox.js";

// Re-export sandbox types and runners
export {
  executeInWorkerThread,
  createSandboxedEvaluator,
  createPooledSandboxEvaluator,
  createDistributedSandboxEvaluator,
  createUnifiedSandboxEvaluator,
  WarmSandboxPool,
  DistributedSandboxClient,
  UnifiedSandboxDispatcher,
  getDefaultSandboxPool,
  shutdownDefaultSandboxPool,
  type SandboxResourceLimits,
  type SandboxedScriptOptions,
  type SandboxPoolOptions,
  type PoolStats,
  type DistributedSandboxOptions,
  type DistributedSandboxStats,
  type RemoteHealthResult,
  type UnifiedSandboxOptions,
};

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
  script?: string;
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

  if ((rule.pattern || rule.marker) && typeof rule.count === "number") {
    const itemRx = rule.pattern
      ? new RegExp(rule.pattern, "gim")
      : new RegExp(rule.marker!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    const matches = section.match(itemRx);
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

/**
 * Built-in evaluator: 'sandboxed_script'
 * Executes untrusted rule code inside an isolated Worker thread with hard timeouts and memory limits.
 */
export const sandboxedScriptEvaluator: RuleEvaluatorFn = async (rule, context) => {
  const script = typeof rule.script === "string"
    ? rule.script
    : typeof rule.options?.script === "string"
    ? rule.options.script
    : "";

  if (!script) {
    return [
      {
        ruleId: rule.id,
        componentKey: rule.componentKey,
        componentLabel: rule.componentLabel,
        severity: "error",
        message: `CONFIG_ERROR: Rule '${rule.id}' of type 'sandboxed_script' must provide a script string in 'script' or 'options.script'.`,
      },
    ];
  }

  const timeoutMs = typeof rule.options?.timeoutMs === "number" ? rule.options.timeoutMs : 500;
  const maxMemoryMb = typeof rule.options?.maxMemoryMb === "number" ? rule.options.maxMemoryMb : 32;

  return executeInWorkerThread(rule, context, script, { timeoutMs, maxMemoryMb });
};

// ─── Rule Engine Registry Class ───────────────────────────────────────────────

export class SDSRuleEngine {
  private evaluators = new Map<string, RuleEvaluatorFn>();

  constructor() {
    // Register standard built-in evaluators
    this.registerEvaluator("min_items", minItemsEvaluator);
    this.registerEvaluator("pattern_match", patternMatchEvaluator);
    this.registerEvaluator("ast_structure", astStructureEvaluator);
    this.registerEvaluator("sandboxed_script", sandboxedScriptEvaluator);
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
   * Registers an isolated sandboxed script as a named evaluator.
   */
  public registerSandboxedScript(type: string, options: SandboxedScriptOptions): void {
    this.registerEvaluator(type, createSandboxedEvaluator(options));
  }

  /**
   * Registers an isolated sandboxed script backed by a warm persistent worker pool.
   * Workers are automatically recycled after N executions to prevent memory drift.
   */
  public registerPooledSandboxedScript(
    type: string,
    options: SandboxedScriptOptions & SandboxPoolOptions,
    pool?: WarmSandboxPool
  ): void {
    this.registerEvaluator(type, createPooledSandboxEvaluator(options, pool));
  }

  /**
   * Registers an isolated sandboxed script backed by a distributed remote microVM or isolate mesh.
   */
  public registerDistributedScript(
    type: string,
    options: SandboxedScriptOptions & DistributedSandboxOptions,
    client?: DistributedSandboxClient
  ): void {
    this.registerEvaluator(type, createDistributedSandboxEvaluator(options, client));
  }

  /**
   * Registers a sandboxed script backed by a unified dispatcher (local pool, distributed mesh, or hybrid).
   */
  public registerUnifiedSandboxedScript(
    type: string,
    options: SandboxedScriptOptions & UnifiedSandboxOptions,
    dispatcher?: UnifiedSandboxDispatcher
  ): void {
    this.registerEvaluator(type, createUnifiedSandboxEvaluator(options, dispatcher));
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
   * Synchronously evaluates a set of rules against skill content.
   * Note: For rules involving async or worker-based sandboxing, use evaluateRulesAsync().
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

  /**
   * Asynchronously evaluates rules, properly awaiting worker thread sandboxes
   * and async evaluators.
   */
  public async evaluateRulesAsync(
    rules: readonly RuleDefinition[],
    context: RuleEvaluationContext
  ): Promise<SDSRuleFinding[]> {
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
        const result = await evaluator(rule, context);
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
 * Canonical evaluateSDSRules entry point (synchronous for built-in spec rules).
 * Preserves exact signature and return format.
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
        pattern: r.pattern,
      }));

  const context = buildEvaluationContext(rawContent);
  return engine.evaluateRules(rulesToRun, context);
}

/**
 * Asynchronous evaluateSDSRules entry point for sandboxed worker execution.
 */
export async function evaluateSDSRulesAsync(
  rawContent: string,
  customRules?: readonly RuleDefinition[],
  engine: SDSRuleEngine = defaultRuleEngine
): Promise<SDSRuleFinding[]> {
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
        pattern: r.pattern,
      }));

  const context = buildEvaluationContext(rawContent);
  return engine.evaluateRulesAsync(rulesToRun, context);
}
