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
  WarmSandboxPool,
  createPooledSandboxEvaluator,
  DistributedSandboxClient,
  UnifiedSandboxDispatcher,
  createDistributedSandboxEvaluator,
  createUnifiedSandboxEvaluator,
  AsyncAttestationBroker,
  verifyAttestationReceipt,
  SignedExecutionAttestation,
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

test("sandbox pool: evaluates multiple tasks across warm persistent workers with high throughput", async () => {
  const pool = new WarmSandboxPool({
    minWorkers: 2,
    maxWorkers: 3,
    maxExecutionsBeforeRecycle: 10,
    timeoutMs: 3000,
  });

  try {
    const validScript = `
      function evaluate(rule, context) {
        const identity = context.sections.get("identity") || "";
        if (!identity.includes("consensus")) {
          return [{ ruleId: rule.id, severity: "error", message: "Missing consensus keyword" }];
        }
        return [];
      }
    `;

    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_pool_consensus",
      type: "sandboxed_script",
      severity: "error",
      description: "Check consensus keyword.",
    };

    // Run 6 concurrent evaluations through the warm pool
    const tasks = Array.from({ length: 6 }, () =>
      pool.execute(rule, context, validScript)
    );

    const results = await Promise.all(tasks);

    for (const findings of results) {
      assert.equal(findings.length, 0);
    }

    const stats = pool.getStats();
    assert.equal(stats.totalExecutions, 6);
    assert.ok(stats.totalWorkers >= 2);
  } finally {
    await pool.drain();
  }
});

test("sandbox pool: automatically recycles workers after N executions to prevent memory accumulation", async () => {
  const pool = new WarmSandboxPool({
    minWorkers: 1,
    maxWorkers: 2,
    maxExecutionsBeforeRecycle: 3, // Low threshold to force recycling
    timeoutMs: 3000,
  });

  try {
    const simpleScript = `
      function evaluate(rule, context) {
        return [];
      }
    `;

    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_recycle_test",
      type: "sandboxed_script",
      severity: "info",
      description: "Recycle test rule.",
    };

    // Run 7 sequential executions: should trigger at least 2 worker recycles
    for (let i = 0; i < 7; i++) {
      const findings = await pool.execute(rule, context, simpleScript);
      assert.equal(findings.length, 0);
    }

    const stats = pool.getStats();
    assert.equal(stats.totalExecutions, 7);
    assert.ok(
      stats.recycledWorkers >= 2,
      `Expected at least 2 recycles for 7 jobs with threshold 3, got: ${stats.recycledWorkers}`
    );
  } finally {
    await pool.drain();
  }
});

test("sandbox pool: terminates infinite loop with RULE_TIMEOUT and recovers pool for next tasks", async () => {
  const pool = new WarmSandboxPool({
    minWorkers: 1,
    maxWorkers: 2,
    maxExecutionsBeforeRecycle: 10,
    timeoutMs: 2000,
  });

  try {
    const runawayScript = `
      function evaluate(rule, context) {
        while (true) {}
        return [];
      }
    `;

    const healthyScript = `
      function evaluate(rule, context) {
        return [];
      }
    `;

    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const timeoutRule: RuleDefinition = {
      id: "rule_pool_loop",
      type: "sandboxed_script",
      severity: "error",
      description: "Runaway pool rule.",
    };

    // Run infinite loop task: worker should be killed by timeout watchdog
    const timeoutFindings = await pool.execute(timeoutRule, context, runawayScript, {
      timeoutMs: 150,
    });

    assert.equal(timeoutFindings.length, 1);
    assert.equal(timeoutFindings[0].ruleId, "rule_pool_loop");
    assert.ok(timeoutFindings[0].message.includes("RULE_TIMEOUT"));

    // Verify the pool automatically recovered a healthy worker and can execute subsequent tasks
    const healthyRule: RuleDefinition = {
      id: "rule_pool_healthy",
      type: "sandboxed_script",
      severity: "info",
      description: "Healthy rule after timeout recovery.",
    };

    const healthyFindings = await pool.execute(healthyRule, context, healthyScript);
    assert.equal(healthyFindings.length, 0);

    const stats = pool.getStats();
    assert.ok(stats.recycledWorkers >= 1, "Guilty worker should have been recycled after timeout");
  } finally {
    await pool.drain();
  }
});

test("sandbox pool: terminates OOM memory bomb with RULE_OOM and recovers pool", async () => {
  const pool = new WarmSandboxPool({
    minWorkers: 1,
    maxWorkers: 2,
    maxExecutionsBeforeRecycle: 10,
    timeoutMs: 2000,
    maxMemoryMb: 16,
  });

  try {
    const memoryBombScript = `
      function evaluate(rule, context) {
        const leak = [];
        while (true) {
          leak.push(new Array(1000000).fill("POOL_HEAP_EXPANSION"));
        }
        return [];
      }
    `;

    const healthyScript = `
      function evaluate(rule, context) {
        return [];
      }
    `;

    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const oomRule: RuleDefinition = {
      id: "rule_pool_oom",
      type: "sandboxed_script",
      severity: "error",
      description: "Pool memory bomb.",
    };

    const oomFindings = await pool.execute(oomRule, context, memoryBombScript);
    assert.equal(oomFindings.length, 1);
    assert.ok(
      oomFindings[0].message.includes("RULE_OOM") || oomFindings[0].message.includes("RULE_CRASH")
    );

    // Pool must recover and process the next task cleanly
    const healthyRule: RuleDefinition = {
      id: "rule_pool_healthy_post_oom",
      type: "sandboxed_script",
      severity: "info",
      description: "Healthy rule after OOM recovery.",
    };

    const healthyFindings = await pool.execute(healthyRule, context, healthyScript);
    assert.equal(healthyFindings.length, 0);
  } finally {
    await pool.drain();
  }
});

test("sandbox pool: SDSRuleEngine registerPooledSandboxedScript integration", async () => {
  const engine = new SDSRuleEngine();
  const pool = new WarmSandboxPool({ minWorkers: 1, maxWorkers: 2, maxExecutionsBeforeRecycle: 5 });

  try {
    engine.registerPooledSandboxedScript("pooled_wal_check", {
      timeoutMs: 1000,
      script: `
        function evaluate(rule, context) {
          const c6 = context.sections.get("constraint_matrix") || "";
          if (!c6.includes("WAL")) {
            return [{
              ruleId: rule.id,
              componentKey: "constraint_matrix",
              severity: "error",
              message: "Missing WAL"
            }];
          }
          return [];
        }
      `,
    }, pool);

    assert.equal(engine.hasEvaluator("pooled_wal_check"), true);

    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_pooled_wal",
      type: "pooled_wal_check",
      componentKey: "constraint_matrix",
      severity: "error",
      description: "Pooled WAL check.",
    };

    const findings = await engine.evaluateRulesAsync([rule], context);
    assert.equal(findings.length, 0);
  } finally {
    await pool.drain();
  }
});

test("sandbox pool: scale-to-zero launches with 0 workers and provisions on-demand", async () => {
  const pool = new WarmSandboxPool({
    minWorkers: 0,
    maxWorkers: 2,
    scaleToZero: true,
    idleTimeoutMs: 1000,
  });

  try {
    // Allow any in-flight worker-thread teardown from prior tests to settle
    await new Promise((r) => setTimeout(r, 80));
    const statsInitial = pool.getStats();
    assert.equal(statsInitial.totalWorkers, 0, "Pool should start with 0 workers when scaleToZero is enabled");

    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_demand_provision",
      type: "sandboxed_script",
      severity: "info",
      description: "On-demand provision rule.",
    };

    const findings = await pool.execute(rule, context, `function() { return []; }`);
    assert.equal(findings.length, 0);

    const statsAfter = pool.getStats();
    assert.ok(statsAfter.totalWorkers >= 1, "Pool should have scaled up to provision worker on demand");
    assert.equal(statsAfter.totalExecutions, 1);
  } finally {
    await pool.drain();
  }
});


test("sandbox pool: adaptive reaper scales down idle workers after idleTimeoutMs", async () => {
  const pool = new WarmSandboxPool({
    minWorkers: 0,
    maxWorkers: 2,
    idleTimeoutMs: 60, // Rapid reaper timeout for fast test verification
  });

  try {
    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_reaper_test",
      type: "sandboxed_script",
      severity: "info",
      description: "Reaper test rule.",
    };

    const findings = await pool.execute(rule, context, `function() { return []; }`);
    assert.equal(findings.length, 0);

    // Give the reaper timer generous time to trigger (reaper fires at 60ms; 300ms = 5× safety budget)
    await new Promise((r) => setTimeout(r, 300));

    const stats = pool.getStats();
    assert.ok(stats.reapedWorkers >= 1, `Expected at least 1 reaped worker, got: ${stats.reapedWorkers}`);
    assert.equal(stats.totalWorkers, 0, "Pool should have scaled down to zero idle workers");

  } finally {
    await pool.drain();
  }
});

test("distributed sandbox: successfully evaluates rule via remote microVM/isolate endpoint", async () => {
  const mockFetch: typeof fetch = async () => {
    return new Response(
      JSON.stringify({
        status: "ok",
        findings: [
          {
            ruleId: "remote_rule_1",
            severity: "warn",
            message: "Remote isolate evaluation passed with warning.",
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const client = new DistributedSandboxClient({
    endpointUrl: "https://sandbox-mesh.internal/eval",
    authToken: "secret-token-xyz",
    customFetch: mockFetch,
  });

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);
  const rule: RuleDefinition = {
    id: "remote_rule_1",
    type: "distributed_script",
    severity: "warn",
    description: "Distributed isolate test",
  };

  const findings = await client.execute(rule, context, `function() { return []; }`);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].message, "Remote isolate evaluation passed with warning.");
  const stats = client.getStats();
  assert.equal(stats.totalRemoteRequests, 1);
  assert.equal(stats.successfulRequests, 1);
});

test("distributed sandbox: forwards tenant headers (X-Tenant-Id, X-Sandbox-Tier, X-Region-Routing)", async () => {
  let capturedHeaders: HeadersInit | undefined;
  const mockFetch: typeof fetch = async (_url, init) => {
    capturedHeaders = init?.headers;
    return new Response(JSON.stringify({ status: "ok", findings: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const client = new DistributedSandboxClient({
    endpointUrl: "https://sandbox-mesh.internal/eval",
    authToken: "bearer-token-123",
    tenantId: "tenant-enterprise-42",
    sandboxTier: "isolated-microvm",
    region: "eu-west-1",
    customFetch: mockFetch,
  });

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);
  const rule: RuleDefinition = {
    id: "header_test",
    type: "distributed_script",
    severity: "info",
    description: "Header check",
  };

  await client.execute(rule, context, `function() { return []; }`);
  assert.ok(capturedHeaders);
  const headers = capturedHeaders as Record<string, string>;
  assert.equal(headers["X-Tenant-Id"], "tenant-enterprise-42");
  assert.equal(headers["X-Sandbox-Tier"], "isolated-microvm");
  assert.equal(headers["X-Region-Routing"], "eu-west-1");
  assert.equal(headers["Authorization"], "Bearer bearer-token-123");
});

test("distributed sandbox: maps remote HTTP 504 to RULE_TIMEOUT", async () => {
  const mockFetch: typeof fetch = async () => {
    return new Response("Gateway Timeout", { status: 504 });
  };

  const client = new DistributedSandboxClient({
    endpointUrl: "https://sandbox-mesh.internal/eval",
    customFetch: mockFetch,
  });

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);
  const rule: RuleDefinition = {
    id: "rule_timeout_test",
    type: "distributed_script",
    severity: "error",
    description: "Timeout check",
  };

  const findings = await client.execute(rule, context, `function() {}`);
  assert.equal(findings.length, 1);
  assert.ok(findings[0].message.includes("RULE_TIMEOUT"));
  assert.ok(findings[0].message.includes("504"));
  const stats = client.getStats();
  assert.equal(stats.timeoutFailures, 1);
});

test("distributed sandbox: maps remote HTTP 507 to RULE_OOM", async () => {
  const mockFetch: typeof fetch = async () => {
    return new Response("Insufficient Storage / Memory Exhaustion", { status: 507 });
  };

  const client = new DistributedSandboxClient({
    endpointUrl: "https://sandbox-mesh.internal/eval",
    customFetch: mockFetch,
  });

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);
  const rule: RuleDefinition = {
    id: "rule_oom_test",
    type: "distributed_script",
    severity: "error",
    description: "OOM check",
  };

  const findings = await client.execute(rule, context, `function() {}`);
  assert.equal(findings.length, 1);
  assert.ok(findings[0].message.includes("RULE_OOM"));
  assert.ok(findings[0].message.includes("507"));
  const stats = client.getStats();
  assert.equal(stats.oomFailures, 1);
});

test("distributed sandbox: fail-closed blocks unreachable endpoint when allowFallbackToLocal is false", async () => {
  const mockFetch: typeof fetch = async () => {
    throw new Error("Connection refused (ECONNREFUSED)");
  };

  const client = new DistributedSandboxClient({
    endpointUrl: "https://sandbox-mesh.internal/eval",
    allowFallbackToLocal: false,
    customFetch: mockFetch,
  });

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);
  const rule: RuleDefinition = {
    id: "rule_unreachable",
    type: "distributed_script",
    severity: "error",
    description: "Unreachable check",
  };

  const findings = await client.execute(rule, context, `function() {}`);
  assert.equal(findings.length, 1);
  assert.ok(findings[0].message.includes("RULE_REMOTE_UNAVAILABLE"));
  assert.ok(findings[0].message.includes("ECONNREFUSED"));
});

test("distributed sandbox: falls back to local WarmSandboxPool when allowFallbackToLocal is true", async () => {
  const localPool = new WarmSandboxPool({ minWorkers: 1, maxWorkers: 2 });
  try {
    const mockFetch: typeof fetch = async () => {
      throw new Error("Remote isolate unavailable");
    };

    const client = new DistributedSandboxClient(
      {
        endpointUrl: "https://sandbox-mesh.internal/eval",
        allowFallbackToLocal: true,
        customFetch: mockFetch,
      },
      localPool
    );

    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_fallback",
      type: "distributed_script",
      severity: "info",
      description: "Fallback check",
    };

    const findings = await client.execute(rule, context, `function() { return []; }`);
    assert.equal(findings.length, 0);
    const stats = client.getStats();
    assert.equal(stats.fallbackExecutions, 1);
  } finally {
    await localPool.drain();
  }
});

test("distributed sandbox: checkHealth returns healthy on successful ping", async () => {
  const mockFetch: typeof fetch = async (url) => {
    if (String(url).endsWith("/health")) {
      return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
    }
    return new Response("Not found", { status: 404 });
  };

  const client = new DistributedSandboxClient({
    endpointUrl: "https://sandbox-mesh.internal/eval",
    customFetch: mockFetch,
  });

  const health = await client.checkHealth();
  assert.equal(health.status, "healthy");
  assert.ok(typeof health.latencyMs === "number");
});

test("unified dispatcher: routes to distributed client or local pool according to mode", async () => {
  let remoteCalled = false;
  const mockFetch: typeof fetch = async () => {
    remoteCalled = true;
    return new Response(JSON.stringify({ status: "ok", findings: [] }), { status: 200 });
  };

  const dispatcher = new UnifiedSandboxDispatcher({
    mode: "distributed",
    distributedOptions: {
      endpointUrl: "https://sandbox-mesh.internal/eval",
      customFetch: mockFetch,
    },
  });

  try {
    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_dispatcher",
      type: "unified_script",
      severity: "info",
      description: "Dispatcher check",
    };

    await dispatcher.execute(rule, context, `function() { return []; }`);
    assert.equal(remoteCalled, true, "Should have routed to remote distributed sandbox");
  } finally {
    await dispatcher.drain();
  }
});

test("SDSRuleEngine: registerDistributedScript integration", async () => {
  const mockFetch: typeof fetch = async () => {
    return new Response(
      JSON.stringify({
        status: "ok",
        findings: [
          {
            ruleId: "engine_remote_rule",
            severity: "warn",
            message: "Engine distributed rule executed successfully.",
          },
        ],
      }),
      { status: 200 }
    );
  };

  const engine = new SDSRuleEngine();
  engine.registerDistributedScript("remote_evaluator", {
    endpointUrl: "https://sandbox-mesh.internal/eval",
    script: `function() {}`,
    customFetch: mockFetch,
  });

  const context = buildEvaluationContext(FIXTURE_MARKDOWN);
  const rules: RuleDefinition[] = [
    {
      id: "engine_remote_rule",
      type: "remote_evaluator",
      severity: "warn",
      description: "Distributed engine check",
    },
  ];

  const findings = await engine.evaluateRulesAsync(rules, context);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].message, "Engine distributed rule executed successfully.");
});

test("attestation broker: submits async job and receives Ed25519 signed attestation", async () => {
  const localPool = new WarmSandboxPool({ minWorkers: 1, maxWorkers: 2 });
  try {
    const broker = new AsyncAttestationBroker({ pool: localPool });
    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_async_attest",
      type: "async_script",
      severity: "warn",
      description: "Async attestation test",
    };

    const script = `
      function evaluate(rule, context) {
        return [{ ruleId: rule.id, severity: "warn", message: "Attestation finding generated." }];
      }
    `;

    const submission = await broker.submitJob(rule, context, script);
    assert.ok(submission.jobId.startsWith("attest-job-"));
    assert.equal(submission.status, "QUEUED");

    const attestation = await broker.waitForAttestation(submission.jobId, 3000);
    assert.equal(attestation.jobId, submission.jobId);
    assert.equal(attestation.status, "COMPLETED");
    assert.equal(attestation.findings.length, 1);
    assert.equal(attestation.findings[0].message, "Attestation finding generated.");
    assert.ok(attestation.signature.length > 20);
    assert.ok(attestation.publicKeyPem.includes("BEGIN PUBLIC KEY"));
  } finally {
    await localPool.drain();
  }
});

test("attestation broker: verifyAttestationReceipt validates authentic signed execution receipt", async () => {
  const localPool = new WarmSandboxPool({ minWorkers: 1, maxWorkers: 2 });
  try {
    const broker = new AsyncAttestationBroker({ pool: localPool });
    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_crypto_valid",
      type: "async_script",
      severity: "info",
      description: "Receipt validation test",
    };

    const script = `function evaluate() { return []; }`;
    const { jobId } = await broker.submitJob(rule, context, script);
    const attestation = await broker.waitForAttestation(jobId, 3000);

    const verification = verifyAttestationReceipt(attestation);
    assert.equal(verification.verified, true);
    assert.equal(verification.error, undefined);
  } finally {
    await localPool.drain();
  }
});

test("attestation broker: detects tampered findings in attestation receipt", async () => {
  const localPool = new WarmSandboxPool({ minWorkers: 1, maxWorkers: 2 });
  try {
    const broker = new AsyncAttestationBroker({ pool: localPool });
    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_tamper_test",
      type: "async_script",
      severity: "info",
      description: "Tamper detection test",
    };

    const script = `function evaluate() { return []; }`;
    const { jobId } = await broker.submitJob(rule, context, script);
    const attestation = await broker.waitForAttestation(jobId, 3000);

    // Tamper with the findings array without updating the signature
    const tampered: SignedExecutionAttestation = {
      ...attestation,
      findings: [
        {
          ruleId: "forged_rule",
          severity: "error",
          message: "Forged attacker finding",
        },
      ],
    };

    const verification = verifyAttestationReceipt(tampered);
    assert.equal(verification.verified, false);
    assert.ok(verification.error?.includes("tampering detected"));
  } finally {
    await localPool.drain();
  }
});

test("attestation broker: records TIMEOUT status and valid attestation on runaway rule", async () => {
  const localPool = new WarmSandboxPool({ minWorkers: 1, maxWorkers: 2, timeoutMs: 150 });
  try {
    const broker = new AsyncAttestationBroker({ pool: localPool });
    const context = buildEvaluationContext(FIXTURE_MARKDOWN);
    const rule: RuleDefinition = {
      id: "rule_broker_loop",
      type: "async_script",
      severity: "error",
      description: "Loop check",
    };

    const runawayScript = `function evaluate() { while(true){} }`;
    const { jobId } = await broker.submitJob(rule, context, runawayScript, { timeoutMs: 150 });
    const attestation = await broker.waitForAttestation(jobId, 3000);

    assert.equal(attestation.status, "TIMEOUT");
    assert.ok(attestation.findings[0].message.includes("RULE_TIMEOUT"));
    // Even timeout attestations are authentic and verifiable
    const verification = verifyAttestationReceipt(attestation);
    assert.equal(verification.verified, true);
  } finally {
    await localPool.drain();
  }
});

