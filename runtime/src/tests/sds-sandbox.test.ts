/**
 * Tests for SDS Sandbox Execution Engine (Worker Threads & VM Context)
 *
 * Verifies:
 *   1. CPU Starvation / Infinite Loop termination (RULE_TIMEOUT)
 *   2. Memory Ceiling enforcement (RULE_OOM)
 *   3. Privilege stripping (no process, no fetch)
 *   4. Valid custom rule evaluation inside isolated Worker Thread
 *   5. In-process VM context execution with CPU timeout
 */

import assert from "node:assert/strict";
import test from "node:test";
import {
  executeInWorkerThread,
  executeInVmContext,
} from "../sds-sandbox.js";
import {
  SDSRuleEngine,
  buildEvaluationContext,
  RuleDefinition,
} from "../sds-rule-engine.js";

const FIXTURE_MARKDOWN = `---
skill_name: "sandbox_test_skill"
version: "1.0.0"
tier: 1
---

## Component 2: Professional Identity
I am an expert in distributed transactions and consensus algorithms.

## Component 6: Constraint Matrix
- Hard constraint: Never commit two-phase commit without persistent WAL.
- Hard constraint: Max replica lag must not exceed 250ms.
`;

test("sandbox: terminates infinite loop with RULE_TIMEOUT without freezing main process", async () => {
  const infiniteLoopScript = `
    function evaluate(rule, context) {
      // Intentional infinite loop simulating runaway CPU or ReDoS
      while (true) {}
      return [];
    }
  `;

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);
  const rule: RuleDefinition = {
    id: "rule_runaway_loop",
    type: "sandboxed_script",
    severity: "error",
    description: "Runaway CPU rule.",
  };

  const t0 = Date.now();
  const findings = await executeInWorkerThread(rule, context, infiniteLoopScript, {
    timeoutMs: 150,
  });
  const elapsed = Date.now() - t0;

  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, "rule_runaway_loop");
  assert.equal(findings[0].severity, "error");
  assert.ok(findings[0].message.includes("RULE_TIMEOUT"));
  assert.ok(elapsed >= 140 && elapsed < 2000, `Execution should abort near timeout: took ${elapsed}ms`);
});

test("sandbox: catches memory exhaustion with RULE_OOM without crashing host heap", async () => {
  const memoryExhaustionScript = `
    function evaluate(rule, context) {
      // Allocate large chunks in a loop to breach V8 memory ceiling
      const leak = [];
      while (true) {
        leak.push(new Array(1000000).fill("MALICIOUS_HEAP_EXPANSION"));
      }
      return [];
    }
  `;

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);
  const rule: RuleDefinition = {
    id: "rule_memory_bomb",
    type: "sandboxed_script",
    severity: "error",
    description: "Memory allocation bomb.",
  };

  const findings = await executeInWorkerThread(rule, context, memoryExhaustionScript, {
    timeoutMs: 2000,
    maxMemoryMb: 16,
  });

  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, "rule_memory_bomb");
  assert.equal(findings[0].severity, "error");
  assert.ok(
    findings[0].message.includes("RULE_OOM") || findings[0].message.includes("RULE_CRASH"),
    `Expected OOM/Crash finding, got: ${findings[0].message}`
  );
});

test("sandbox: global environment has dangerous primitives stripped", async () => {
  const privilegeInspectionScript = `
    function evaluate(rule, context) {
      const findings = [];
      const hasProcess = typeof globalThis.process !== "undefined";
      const hasFetch = typeof globalThis.fetch !== "undefined";

      if (hasProcess) {
        findings.push({ ruleId: rule.id, severity: "error", message: "SECURITY_FAIL: process is accessible" });
      }
      if (hasFetch) {
        findings.push({ ruleId: rule.id, severity: "error", message: "SECURITY_FAIL: fetch is accessible" });
      }

      if (findings.length === 0) {
        findings.push({ ruleId: rule.id, severity: "info", message: "PRIVILEGES_STRIPPED_SUCCESS" });
      }
      return findings;
    }
  `;

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);
  const rule: RuleDefinition = {
    id: "rule_security_inspection",
    type: "sandboxed_script",
    severity: "error",
    description: "Sandbox security inspection.",
  };

  const findings = await executeInWorkerThread(rule, context, privilegeInspectionScript, {
    timeoutMs: 1000,
  });

  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, "rule_security_inspection");
  assert.equal(findings[0].message, "PRIVILEGES_STRIPPED_SUCCESS");
});

test("sandbox: successfully evaluates custom third-party rule in worker thread", async () => {
  const customWalRuleScript = `
    function evaluate(rule, context) {
      const c6 = context.sections.get("constraint_matrix") || "";
      if (!c6.includes("WAL")) {
        return [{
          ruleId: rule.id,
          componentKey: "constraint_matrix",
          severity: "error",
          message: "Consensus skills must require Write-Ahead Logging (WAL) in Component 6."
        }];
      }
      return [];
    }
  `;

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);
  const rule: RuleDefinition = {
    id: "rule_wal_mandatory",
    type: "sandboxed_script",
    componentKey: "constraint_matrix",
    severity: "error",
    description: "WAL requirement.",
  };

  // Positive case: FIXTURE_MARKDOWN mentions WAL -> 0 findings
  const positiveFindings = await executeInWorkerThread(rule, context, customWalRuleScript, {
    timeoutMs: 1000,
  });
  assert.equal(positiveFindings.length, 0);

  // Negative case: skill without WAL
  const contextWithoutWal = buildEvaluationContext(`
## Component 2: Professional Identity
Basic backend worker.

## Component 6: Constraint Matrix
- Max replica lag must not exceed 250ms.
  `);

  const negativeFindings = await executeInWorkerThread(rule, contextWithoutWal, customWalRuleScript, {
    timeoutMs: 1000,
  });

  assert.equal(negativeFindings.length, 1);
  assert.equal(negativeFindings[0].ruleId, "rule_wal_mandatory");
  assert.equal(negativeFindings[0].severity, "error");
  assert.ok(negativeFindings[0].message.includes("Write-Ahead Logging"));
});

test("sandbox: VM context mode executes synchronous rules with CPU timeout", () => {
  const context = buildEvaluationContext(FIXTURE_MARKDOWN);

  const timeoutRule: RuleDefinition = {
    id: "rule_vm_timeout",
    type: "vm_script",
    severity: "error",
    description: "VM synchronous timeout test.",
  };

  const findings = executeInVmContext(
    timeoutRule,
    context,
    `function(r, c) { while (true) {} }`,
    { timeoutMs: 50 }
  );

  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, "rule_vm_timeout");
  assert.equal(findings[0].severity, "error");
  assert.ok(findings[0].message.includes("RULE_TIMEOUT"));
});

test("sandbox: engine integration with registerSandboxedScript and evaluateRulesAsync", async () => {
  const engine = new SDSRuleEngine();

  engine.registerSandboxedScript("custom_replica_limit", {
    timeoutMs: 1000,
    maxMemoryMb: 32,
    script: `
      function evaluate(rule, context) {
        const sec = context.sections.get("constraint_matrix") || "";
        const maxLag = rule.options && rule.options.maxLag ? rule.options.maxLag : 500;
        const match = sec.match(/(\\d+)ms/);
        if (match && parseInt(match[1], 10) > maxLag) {
          return [{
            ruleId: rule.id,
            componentKey: "constraint_matrix",
            severity: "warn",
            message: "Replica lag threshold exceeds allowed limit of " + maxLag + "ms."
          }];
        }
        return [];
      }
    `,
  });

  assert.equal(engine.hasEvaluator("custom_replica_limit"), true);

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);

  // FIXTURE_MARKDOWN has 250ms. If rule allows max 100ms -> fires warning
  const strictRule: RuleDefinition = {
    id: "rule_strict_lag",
    type: "custom_replica_limit",
    componentKey: "constraint_matrix",
    severity: "warn",
    description: "Strict replica lag check.",
    options: { maxLag: 100 },
  };

  const findings = await engine.evaluateRulesAsync([strictRule], context);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, "rule_strict_lag");
  assert.ok(findings[0].message.includes("exceeds allowed limit of 100ms"));
});
