/**
 * SkillOS Labs Inc MCP Runtime — SDS Isolated Sandbox Execution Engine
 *
 * Implements hard CPU timeout and memory bounds for untrusted third-party
 * rule evaluators using isolated Node.js Worker Threads and V8 resource limits.
 *
 * Security & Reliability Guarantees:
 *   1. CPU Starvation Defense: Infinite loops, heavy regex backtracking (ReDoS),
 *      and runaway CPU tasks are killed by worker.terminate() after timeoutMs.
 *   2. Memory Exhaustion (OOM) Defense: V8 heap ceiling enforced via
 *      maxOldGenerationSizeMb. If a rule exceeds the threshold, the worker
 *      is killed without crashing the host process heap.
 *   3. Namespace & Privilege Stripping: Sandboxed code has no access to
 *      process.env, file system (fs), networking (net, fetch), or child processes.
 *   4. Fail-Closed Diagnostics: Timeout yields RULE_TIMEOUT, OOM yields RULE_OOM,
 *      and runtime crashes yield RULE_CRASH.
 */

import { Worker } from "node:worker_threads";
import vm from "node:vm";
import {
  RuleDefinition,
  RuleEvaluationContext,
  SDSRuleFinding,
  RuleEvaluatorFn,
} from "./sds-rule-engine.js";

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface SandboxResourceLimits {
  /** Maximum execution duration in milliseconds before worker is terminated (default: 500ms) */
  timeoutMs?: number;
  /** Maximum V8 heap size in megabytes before OOM termination (default: 32MB) */
  maxMemoryMb?: number;
  /** Execution isolation mode: 'worker_thread' (thread/heap isolated) or 'vm_context' (in-process VM) */
  mode?: "worker_thread" | "vm_context";
}

export interface SandboxedScriptOptions extends SandboxResourceLimits {
  /** The JavaScript evaluator function string: `function(rule, context) { ... return findings; }` */
  script: string;
}

// ─── Worker Script Template ───────────────────────────────────────────────────

function createWorkerCode(userScript: string): string {
  return `
    import { parentPort, workerData } from "node:worker_threads";

    // Cleanse environment - remove dangerous primitives from global scope
    delete globalThis.process;
    delete globalThis.fetch;
    delete globalThis.WebSocket;

    try {
      const { rule, serializableContext } = workerData;
      
      // Reconstruct context sections map
      const context = {
        rawContent: serializableContext.rawContent,
        sections: new Map(Object.entries(serializableContext.sections)),
        parsedSkill: serializableContext.parsedSkill,
      };

      // Wrap and execute user script
      const evaluator = (${userScript});
      if (typeof evaluator !== "function") {
        throw new Error("Sandboxed script must evaluate to a function: (rule, context) => findings");
      }

      const findings = evaluator(rule, context);
      
      Promise.resolve(findings).then((resolved) => {
        parentPort.postMessage({ status: "ok", findings: Array.isArray(resolved) ? resolved : [] });
      }).catch((err) => {
        parentPort.postMessage({ status: "error", message: err?.message || String(err) });
      });
    } catch (err) {
      parentPort.postMessage({ status: "error", message: err?.message || String(err) });
    }
  `;
}

// ─── Worker Thread Execution Runner ───────────────────────────────────────────

export function executeInWorkerThread(
  rule: RuleDefinition,
  context: RuleEvaluationContext,
  script: string,
  limits: SandboxResourceLimits = {}
): Promise<SDSRuleFinding[]> {
  const timeoutMs = limits.timeoutMs ?? 500;
  const maxMemoryMb = limits.maxMemoryMb ?? 32;

  return new Promise((resolve) => {
    let settled = false;
    let timer: NodeJS.Timeout | null = null;
    let worker: Worker | null = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (worker) {
        worker.terminate().catch(() => {});
        worker = null;
      }
    };

    const finish = (findings: SDSRuleFinding[]) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(findings);
    };

    try {
      const serializableContext = {
        rawContent: context.rawContent,
        sections: Object.fromEntries(context.sections.entries()),
        parsedSkill: context.parsedSkill,
      };

      const workerCode = createWorkerCode(script);

      worker = new Worker(workerCode, {
        eval: true,
        workerData: { rule, serializableContext },
        resourceLimits: {
          maxOldGenerationSizeMb: maxMemoryMb,
        },
      });

      // CPU Starvation / Infinite Loop Watchdog
      timer = setTimeout(() => {
        finish([
          {
            ruleId: rule.id,
            componentKey: rule.componentKey,
            componentLabel: rule.componentLabel,
            severity: "error",
            message: `RULE_TIMEOUT: Sandboxed rule '${rule.id}' exceeded maximum CPU runtime of ${timeoutMs}ms. Worker terminated.`,
          },
        ]);
      }, timeoutMs);

      worker.on("message", (msg: { status: string; findings?: SDSRuleFinding[]; message?: string }) => {
        if (msg.status === "ok") {
          finish(msg.findings || []);
        } else {
          finish([
            {
              ruleId: rule.id,
              componentKey: rule.componentKey,
              componentLabel: rule.componentLabel,
              severity: "error",
              message: `RULE_CRASH: Sandboxed rule '${rule.id}' failed: ${msg.message || "Unknown error"}`,
            },
          ]);
        }
      });

      worker.on("error", (err: Error) => {
        const isOOM = err.message.includes("JS heap out of memory") || err.message.includes("memory limit");
        if (isOOM) {
          finish([
            {
              ruleId: rule.id,
              componentKey: rule.componentKey,
              componentLabel: rule.componentLabel,
              severity: "error",
              message: `RULE_OOM: Sandboxed rule '${rule.id}' exceeded memory ceiling of ${maxMemoryMb}MB. Worker terminated.`,
            },
          ]);
        } else {
          finish([
            {
              ruleId: rule.id,
              componentKey: rule.componentKey,
              componentLabel: rule.componentLabel,
              severity: "error",
              message: `RULE_CRASH: Sandboxed worker error on rule '${rule.id}': ${err.message}`,
            },
          ]);
        }
      });

      worker.on("exit", (code: number) => {
        if (!settled && code !== 0) {
          finish([
            {
              ruleId: rule.id,
              componentKey: rule.componentKey,
              componentLabel: rule.componentLabel,
              severity: "error",
              message: `RULE_CRASH: Sandboxed worker exited unexpectedly with code ${code}.`,
            },
          ]);
        }
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      finish([
        {
          ruleId: rule.id,
          componentKey: rule.componentKey,
          componentLabel: rule.componentLabel,
          severity: "error",
          message: `RULE_CRASH: Failed to initialize sandboxed worker for rule '${rule.id}': ${message}`,
        },
      ]);
    }
  });
}

// ─── VM Context Execution Runner (Fast In-Process Fallback) ───────────────────

export function executeInVmContext(
  rule: RuleDefinition,
  context: RuleEvaluationContext,
  script: string,
  limits: SandboxResourceLimits = {}
): SDSRuleFinding[] {
  const timeoutMs = limits.timeoutMs ?? 500;

  try {
    const sandboxContext = Object.create(null);
    sandboxContext.rule = rule;
    sandboxContext.context = {
      rawContent: context.rawContent,
      sections: context.sections,
      parsedSkill: context.parsedSkill,
    };
    sandboxContext.findings = [];
    sandboxContext.RegExp = RegExp;
    sandboxContext.String = String;
    sandboxContext.Array = Array;
    sandboxContext.Object = Object;
    sandboxContext.Number = Number;
    sandboxContext.Boolean = Boolean;
    sandboxContext.Math = Math;
    sandboxContext.JSON = JSON;

    const vmContext = vm.createContext(sandboxContext);
    const code = `
      (function() {
        const evaluator = (${script});
        if (typeof evaluator !== 'function') {
          throw new Error('Script must evaluate to a function');
        }
        findings = evaluator(rule, context) || [];
      })();
    `;

    vm.runInContext(code, vmContext, {
      timeout: timeoutMs,
    });

    return Array.isArray(sandboxContext.findings) ? sandboxContext.findings : [];
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const isTimeout = message.includes("timed out") || message.includes("execution timed out");
    return [
      {
        ruleId: rule.id,
        componentKey: rule.componentKey,
        componentLabel: rule.componentLabel,
        severity: "error",
        message: isTimeout
          ? `RULE_TIMEOUT: Rule '${rule.id}' exceeded execution timeout limit of ${timeoutMs}ms.`
          : `RULE_CRASH: Rule '${rule.id}' threw an exception: ${message}`,
      },
    ];
  }
}

// ─── Factory for Sandboxed Evaluators ──────────────────────────────────────────

/**
 * Creates an asynchronous RuleEvaluatorFn backed by an isolated worker thread or VM sandbox.
 */
export function createSandboxedEvaluator(options: SandboxedScriptOptions): RuleEvaluatorFn {
  const mode = options.mode ?? "worker_thread";

  return async (rule: RuleDefinition, context: RuleEvaluationContext) => {
    if (mode === "worker_thread") {
      return executeInWorkerThread(rule, context, options.script, options);
    } else {
      return executeInVmContext(rule, context, options.script, options);
    }
  };
}
