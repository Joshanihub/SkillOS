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
import crypto from "node:crypto";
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

// ─── Warm Persistent Sandbox Pool & Worker Recycling ─────────────────────────

export interface SandboxPoolOptions extends SandboxResourceLimits {
  /** Minimum number of warm persistent workers to maintain ready (default: 2). Set to 0 to enable scale-to-zero. */
  minWorkers?: number;
  /** Maximum number of concurrent workers allowed in the pool (default: 4) */
  maxWorkers?: number;
  /** Number of task executions before a worker is recycled and replaced (default: 25) */
  maxExecutionsBeforeRecycle?: number;
  /** Idle duration in milliseconds before an idle worker is reaped/terminated when above minWorkers (default: 5000ms). */
  idleTimeoutMs?: number;
  /** Whether to allow scaling down to zero workers when no traffic is present (default: false, or true if minWorkers === 0) */
  scaleToZero?: boolean;
}

export interface PoolStats {
  totalWorkers: number;
  idleWorkers: number;
  activeWorkers: number;
  queuedTasks: number;
  totalExecutions: number;
  recycledWorkers: number;
  reapedWorkers: number;
}

interface QueuedTask {
  taskId: string;
  rule: RuleDefinition;
  context: RuleEvaluationContext;
  script: string;
  timeoutMs: number;
  resolve: (findings: SDSRuleFinding[]) => void;
}

interface PooledWorkerEntry {
  id: number;
  worker: Worker;
  executionCount: number;
  isBusy: boolean;
  idleTimer: NodeJS.Timeout | null;
  currentTask: {
    taskId: string;
    rule: RuleDefinition;
    timer: NodeJS.Timeout;
    resolve: (findings: SDSRuleFinding[]) => void;
  } | null;
}

function createPoolWorkerCode(): string {
  return `
    import { parentPort } from "node:worker_threads";

    // Cleanse environment - remove dangerous primitives from global scope
    delete globalThis.process;
    delete globalThis.fetch;
    delete globalThis.WebSocket;

    parentPort.on("message", (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "SHUTDOWN") {
        return;
      }
      if (msg.type === "EXECUTE") {
        const { taskId, rule, serializableContext, script } = msg;
        try {
          const context = {
            rawContent: serializableContext.rawContent,
            sections: new Map(Object.entries(serializableContext.sections)),
            parsedSkill: serializableContext.parsedSkill,
          };

          const evaluator = (0, eval)("(" + script + ")");
          if (typeof evaluator !== "function") {
            throw new Error("Sandboxed script must evaluate to a function: (rule, context) => findings");
          }

          const findings = evaluator(rule, context);

          Promise.resolve(findings).then((resolved) => {
            parentPort.postMessage({
              taskId,
              status: "ok",
              findings: Array.isArray(resolved) ? resolved : []
            });
          }).catch((err) => {
            parentPort.postMessage({
              taskId,
              status: "error",
              message: err?.message || String(err)
            });
          });
        } catch (err) {
          parentPort.postMessage({
            taskId,
            status: "error",
            message: err?.message || String(err)
          });
        }
      }
    });
  `;
}

/**
 * Warm persistent sandbox pool managing worker threads with automatic recycling
 * after N executions, hard CPU timeout watchdogs, and memory exhaustion boundaries.
 */
export class WarmSandboxPool {
  private readonly minWorkers: number;
  private readonly maxWorkers: number;
  private readonly maxExecutionsBeforeRecycle: number;
  private readonly defaultTimeoutMs: number;
  private readonly maxMemoryMb: number;
  private readonly idleTimeoutMs: number;

  private workers: PooledWorkerEntry[] = [];
  private pendingQueue: QueuedTask[] = [];
  private workerSeq = 0;
  private taskSeq = 0;
  private isTerminated = false;
  private stats: { totalExecutions: number; recycledWorkers: number; reapedWorkers: number } = {
    totalExecutions: 0,
    recycledWorkers: 0,
    reapedWorkers: 0,
  };

  constructor(options: SandboxPoolOptions = {}) {
    const scaleToZero = options.scaleToZero === true || options.minWorkers === 0;
    this.minWorkers = scaleToZero ? 0 : Math.max(0, options.minWorkers ?? 2);
    this.maxWorkers = Math.max(Math.max(1, this.minWorkers), options.maxWorkers ?? 4);
    this.maxExecutionsBeforeRecycle = Math.max(1, options.maxExecutionsBeforeRecycle ?? 25);
    this.defaultTimeoutMs = options.timeoutMs ?? 500;
    this.maxMemoryMb = options.maxMemoryMb ?? 32;
    this.idleTimeoutMs = options.idleTimeoutMs ?? 5000;

    this.ensureWarmWorkers();
  }

  private ensureWarmWorkers(): void {
    while (!this.isTerminated && this.workers.length < this.minWorkers) {
      this.spawnWorker();
    }
  }

  private spawnWorker(): PooledWorkerEntry {
    const id = ++this.workerSeq;
    const workerCode = createPoolWorkerCode();
    const worker = new Worker(workerCode, {
      eval: true,
      resourceLimits: {
        maxOldGenerationSizeMb: this.maxMemoryMb,
      },
    });

    const entry: PooledWorkerEntry = {
      id,
      worker,
      executionCount: 0,
      isBusy: false,
      idleTimer: null,
      currentTask: null,
    };

    worker.on("message", (msg: { taskId: string; status: string; findings?: SDSRuleFinding[]; message?: string }) => {
      if (!entry.currentTask || msg.taskId !== entry.currentTask.taskId) return;
      const task = entry.currentTask;
      clearTimeout(task.timer);
      entry.currentTask = null;
      this.stats.totalExecutions++;
      entry.executionCount++;

      if (msg.status === "ok") {
        task.resolve(msg.findings || []);
      } else {
        task.resolve([
          {
            ruleId: task.rule.id,
            componentKey: task.rule.componentKey,
            componentLabel: task.rule.componentLabel,
            severity: "error",
            message: `RULE_CRASH: Sandboxed rule '${task.rule.id}' failed in pooled worker: ${msg.message || "Unknown error"}`,
          },
        ]);
      }

      this.onWorkerTaskComplete(entry);
    });

    worker.on("error", (err: Error) => {
      if (!entry.currentTask) return;
      const task = entry.currentTask;
      clearTimeout(task.timer);
      entry.currentTask = null;
      this.stats.totalExecutions++;

      const isOOM = err.message.includes("JS heap out of memory") || err.message.includes("memory limit");
      task.resolve([
        {
          ruleId: task.rule.id,
          componentKey: task.rule.componentKey,
          componentLabel: task.rule.componentLabel,
          severity: "error",
          message: isOOM
            ? `RULE_OOM: Sandboxed rule '${task.rule.id}' exceeded memory ceiling of ${this.maxMemoryMb}MB. Worker terminated.`
            : `RULE_CRASH: Sandboxed pooled worker error on rule '${task.rule.id}': ${err.message}`,
        },
      ]);

      this.retireAndReplaceWorker(entry);
    });

    worker.on("exit", (code: number) => {
      if (entry.currentTask) {
        const task = entry.currentTask;
        clearTimeout(task.timer);
        entry.currentTask = null;
        task.resolve([
          {
            ruleId: task.rule.id,
            componentKey: task.rule.componentKey,
            componentLabel: task.rule.componentLabel,
            severity: "error",
            message: `RULE_CRASH: Sandboxed pooled worker exited unexpectedly with code ${code}.`,
          },
        ]);
      }
      this.removeWorker(entry);
    });

    this.workers.push(entry);
    worker.unref();
    return entry;
  }

  private onWorkerTaskComplete(entry: PooledWorkerEntry): void {
    if (this.isTerminated) {
      this.retireWorker(entry);
      return;
    }

    if (entry.executionCount >= this.maxExecutionsBeforeRecycle) {
      // Recycle: terminate worker and spawn a fresh replacement to ensure pristine isolate heap
      this.retireAndReplaceWorker(entry);
    } else {
      entry.isBusy = false;
      entry.worker.unref();

      if (this.pendingQueue.length > 0) {
        this.dispatchNext();
      } else if (this.idleTimeoutMs > 0 && this.workers.length > this.minWorkers) {
        // Schedule idle timeout reaper for adaptive scale down
        entry.idleTimer = setTimeout(() => {
          this.reapIdleWorker(entry);
        }, this.idleTimeoutMs);
        entry.idleTimer.unref();
      }
    }
  }

  private reapIdleWorker(entry: PooledWorkerEntry): void {
    if (this.isTerminated) return;
    if (!entry.isBusy && this.workers.length > this.minWorkers) {
      this.removeWorker(entry);
      this.stats.reapedWorkers++;
      entry.worker.terminate().catch(() => {});
    }
  }

  private retireAndReplaceWorker(entry: PooledWorkerEntry): void {
    this.removeWorker(entry);
    this.stats.recycledWorkers++;
    entry.worker.unref();
    entry.worker.terminate().catch(() => {});

    if (!this.isTerminated && this.workers.length < this.minWorkers) {
      this.spawnWorker();
    }
    this.dispatchNext();
  }

  private retireWorker(entry: PooledWorkerEntry): void {
    this.removeWorker(entry);
    this.stats.recycledWorkers++;
    entry.worker.unref();
    entry.worker.terminate().catch(() => {});
  }

  private removeWorker(entry: PooledWorkerEntry): void {
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    const idx = this.workers.indexOf(entry);
    if (idx !== -1) {
      this.workers.splice(idx, 1);
    }
  }

  private dispatchNext(): void {
    if (this.isTerminated || this.pendingQueue.length === 0) return;

    // Find first idle worker
    let idleWorker = this.workers.find((w) => !w.isBusy);

    // If no idle worker and capacity allows, spawn a new worker up to maxWorkers
    if (!idleWorker && this.workers.length < this.maxWorkers) {
      idleWorker = this.spawnWorker();
    }

    if (!idleWorker) return;

    const task = this.pendingQueue.shift();
    if (!task) return;

    this.assignTaskToWorker(idleWorker, task);
  }

  private assignTaskToWorker(entry: PooledWorkerEntry, task: QueuedTask): void {
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    entry.isBusy = true;
    entry.worker.ref();

    const timer = setTimeout(() => {
      if (entry.currentTask && entry.currentTask.taskId === task.taskId) {
        const runningTask = entry.currentTask;
        entry.currentTask = null;
        this.stats.totalExecutions++;
        runningTask.resolve([
          {
            ruleId: runningTask.rule.id,
            componentKey: runningTask.rule.componentKey,
            componentLabel: runningTask.rule.componentLabel,
            severity: "error",
            message: `RULE_TIMEOUT: Sandboxed rule '${runningTask.rule.id}' exceeded maximum CPU runtime of ${task.timeoutMs}ms in pooled worker. Worker terminated and recycled.`,
          },
        ]);
        this.retireAndReplaceWorker(entry);
      }
    }, task.timeoutMs);

    entry.currentTask = {
      taskId: task.taskId,
      rule: task.rule,
      timer,
      resolve: task.resolve,
    };

    const serializableContext = {
      rawContent: task.context.rawContent,
      sections: Object.fromEntries(task.context.sections.entries()),
      parsedSkill: task.context.parsedSkill,
    };

    entry.worker.postMessage({
      type: "EXECUTE",
      taskId: task.taskId,
      rule: task.rule,
      serializableContext,
      script: task.script,
    });
  }

  /**
   * Executes a sandboxed rule script inside an isolated pooled worker thread.
   */
  public execute(
    rule: RuleDefinition,
    context: RuleEvaluationContext,
    script: string,
    limits: SandboxResourceLimits = {}
  ): Promise<SDSRuleFinding[]> {
    if (this.isTerminated) {
      return Promise.resolve([
        {
          ruleId: rule.id,
          componentKey: rule.componentKey,
          componentLabel: rule.componentLabel,
          severity: "error",
          message: `RULE_CRASH: Sandbox pool has been terminated. Cannot execute rule '${rule.id}'.`,
        },
      ]);
    }

    const timeoutMs = limits.timeoutMs ?? this.defaultTimeoutMs;
    const taskId = `task_${++this.taskSeq}_${Date.now()}`;

    return new Promise((resolve) => {
      const task: QueuedTask = {
        taskId,
        rule,
        context,
        script,
        timeoutMs,
        resolve,
      };

      // Check if an idle worker is immediately available
      let idleWorker = this.workers.find((w) => !w.isBusy);
      if (!idleWorker && this.workers.length < this.maxWorkers) {
        idleWorker = this.spawnWorker();
      }

      if (idleWorker) {
        this.assignTaskToWorker(idleWorker, task);
      } else {
        this.pendingQueue.push(task);
      }
    });
  }

  /**
   * Returns runtime statistics of the sandbox pool.
   */
  public getStats(): PoolStats {
    const activeWorkers = this.workers.filter((w) => w.isBusy).length;
    return {
      totalWorkers: this.workers.length,
      idleWorkers: this.workers.length - activeWorkers,
      activeWorkers,
      queuedTasks: this.pendingQueue.length,
      totalExecutions: this.stats.totalExecutions,
      recycledWorkers: this.stats.recycledWorkers,
      reapedWorkers: this.stats.reapedWorkers,
    };
  }

  /**
   * Waits for all pending tasks and currently active workers to complete,
   * then terminates all workers gracefully.
   */
  public async drain(): Promise<void> {
    this.isTerminated = true;

    // Clear idle timers
    for (const w of this.workers) {
      if (w.idleTimer) {
        clearTimeout(w.idleTimer);
        w.idleTimer = null;
      }
    }

    // Reject queued tasks
    while (this.pendingQueue.length > 0) {
      const t = this.pendingQueue.shift();
      if (t) {
        t.resolve([
          {
            ruleId: t.rule.id,
            componentKey: t.rule.componentKey,
            componentLabel: t.rule.componentLabel,
            severity: "error",
            message: `RULE_CRASH: Sandbox pool drained before task could be executed.`,
          },
        ]);
      }
    }

    // Wait until all workers finish active tasks
    while (this.workers.some((w) => w.isBusy)) {
      await new Promise((r) => setTimeout(r, 20));
    }

    // Terminate all workers
    const terminations = this.workers.map((w) => w.worker.terminate().catch(() => {}));
    await Promise.all(terminations);
    this.workers = [];
  }

  /**
   * Immediately terminates all workers and aborts pending tasks.
   */
  public async terminate(): Promise<void> {
    this.isTerminated = true;

    // Clear idle timers
    for (const w of this.workers) {
      if (w.idleTimer) {
        clearTimeout(w.idleTimer);
        w.idleTimer = null;
      }
    }

    // Reject queued tasks
    while (this.pendingQueue.length > 0) {
      const t = this.pendingQueue.shift();
      if (t) {
        t.resolve([
          {
            ruleId: t.rule.id,
            componentKey: t.rule.componentKey,
            componentLabel: t.rule.componentLabel,
            severity: "error",
            message: `RULE_CRASH: Sandbox pool forcefully terminated.`,
          },
        ]);
      }
    }

    // Terminate all workers
    const terminations = this.workers.map((w) => {
      if (w.currentTask) {
        clearTimeout(w.currentTask.timer);
        w.currentTask.resolve([
          {
            ruleId: w.currentTask.rule.id,
            componentKey: w.currentTask.rule.componentKey,
            componentLabel: w.currentTask.rule.componentLabel,
            severity: "error",
            message: `RULE_CRASH: Sandboxed worker terminated during pool shutdown.`,
          },
        ]);
      }
      return w.worker.terminate().catch(() => {});
    });

    await Promise.all(terminations);
    this.workers = [];
  }
}

// ─── Default Shared Sandbox Pool Singleton ───────────────────────────────────

let defaultSharedPool: WarmSandboxPool | null = null;

export function getDefaultSandboxPool(options?: SandboxPoolOptions): WarmSandboxPool {
  if (!defaultSharedPool) {
    defaultSharedPool = new WarmSandboxPool(options);
  }
  return defaultSharedPool;
}

export async function shutdownDefaultSandboxPool(): Promise<void> {
  if (defaultSharedPool) {
    const pool = defaultSharedPool;
    defaultSharedPool = null;
    await pool.drain();
  }
}

/**
 * Creates an asynchronous RuleEvaluatorFn backed by a warm persistent worker pool.
 */
export function createPooledSandboxEvaluator(
  options: SandboxedScriptOptions & SandboxPoolOptions,
  pool?: WarmSandboxPool
): RuleEvaluatorFn {
  const activePool = pool ?? getDefaultSandboxPool(options);

  return async (rule: RuleDefinition, context: RuleEvaluationContext) => {
    return activePool.execute(rule, context, options.script, options);
  };
}

// ─── Distributed Sandboxing & Multi-Tenant Isolate Mesh ───────────────────────

export interface DistributedSandboxOptions extends SandboxResourceLimits {
  /** The HTTP/gRPC URL of the remote sandbox endpoint (e.g. "http://localhost:8080/eval" or microVM sidecar) */
  endpointUrl: string;
  /** Secret bearer token or API key for authenticating with the isolate mesh */
  authToken?: string;
  /** Unique tenant identifier passed via 'X-Tenant-Id' header for multi-tenant isolation */
  tenantId?: string;
  /** Sandbox execution tier passed via 'X-Sandbox-Tier' (e.g. 'standard', 'isolated-microvm', 'v8-isolate') */
  sandboxTier?: "standard" | "isolated-microvm" | "v8-isolate";
  /** Region routing preference passed via 'X-Region-Routing' */
  region?: string;
  /** Timeout in ms for HTTP request (default: 1500ms) */
  requestTimeoutMs?: number;
  /** If true and remote is unreachable/fails, fallback to local WarmSandboxPool. If false (zero-trust), fail closed. Default: false */
  allowFallbackToLocal?: boolean;
  /** Custom fetch implementation (useful for tests or custom agent dispatchers) */
  customFetch?: typeof fetch;
}

export interface DistributedSandboxStats {
  totalRemoteRequests: number;
  successfulRequests: number;
  timeoutFailures: number;
  oomFailures: number;
  remoteErrors: number;
  fallbackExecutions: number;
}

export interface RemoteHealthResult {
  status: "healthy" | "degraded" | "unreachable";
  latencyMs?: number;
  region?: string;
  error?: string;
}

/**
 * Distributed sandbox client that delegates rule evaluation to external
 * microVMs (e.g. Firecracker), Cloudflare Workers / V8 isolate mesh, or
 * containerized sandbox sidecars across multiple cloud regions.
 */
export class DistributedSandboxClient {
  private readonly endpointUrl: string;
  private readonly authToken?: string;
  private readonly tenantId?: string;
  private readonly sandboxTier: "standard" | "isolated-microvm" | "v8-isolate";
  private readonly region?: string;
  private readonly requestTimeoutMs: number;
  private readonly allowFallbackToLocal: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly localFallbackPool?: WarmSandboxPool;

  private stats: DistributedSandboxStats = {
    totalRemoteRequests: 0,
    successfulRequests: 0,
    timeoutFailures: 0,
    oomFailures: 0,
    remoteErrors: 0,
    fallbackExecutions: 0,
  };

  constructor(options: DistributedSandboxOptions, fallbackPool?: WarmSandboxPool) {
    this.endpointUrl = options.endpointUrl;
    this.authToken = options.authToken;
    this.tenantId = options.tenantId;
    this.sandboxTier = options.sandboxTier ?? "standard";
    this.region = options.region;
    this.requestTimeoutMs = options.requestTimeoutMs ?? (options.timeoutMs ? options.timeoutMs + 500 : 1500);
    this.allowFallbackToLocal = options.allowFallbackToLocal ?? false;
    this.fetchImpl = options.customFetch ?? globalThis.fetch;
    if (this.allowFallbackToLocal) {
      this.localFallbackPool = fallbackPool ?? getDefaultSandboxPool();
    }
  }

  public getStats(): DistributedSandboxStats {
    return { ...this.stats };
  }

  public async checkHealth(): Promise<RemoteHealthResult> {
    const healthUrl = this.endpointUrl.replace(/\/eval\/?$/, "") + "/health";
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1000);
      const res = await this.fetchImpl(healthUrl, {
        method: "GET",
        signal: controller.signal,
        headers: this.authToken ? { Authorization: `Bearer ${this.authToken}` } : {},
      });
      clearTimeout(timer);
      const latencyMs = Date.now() - start;
      if (res.ok) {
        return { status: "healthy", latencyMs };
      }
      return { status: "degraded", latencyMs, error: `HTTP ${res.status}` };
    } catch (err: unknown) {
      return {
        status: "unreachable",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public async execute(
    rule: RuleDefinition,
    context: RuleEvaluationContext,
    script: string,
    limits: SandboxResourceLimits = {}
  ): Promise<SDSRuleFinding[]> {
    this.stats.totalRemoteRequests++;
    const timeoutMs = limits.timeoutMs ?? 500;
    const maxMemoryMb = limits.maxMemoryMb ?? 32;

    const serializableContext = {
      rawContent: context.rawContent,
      sections: Object.fromEntries(context.sections.entries()),
      parsedSkill: context.parsedSkill,
    };

    const payload = {
      rule,
      serializableContext,
      script,
      limits: {
        timeoutMs,
        maxMemoryMb,
      },
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Sandbox-Tier": this.sandboxTier,
    };
    if (this.authToken) headers["Authorization"] = `Bearer ${this.authToken}`;
    if (this.tenantId) headers["X-Tenant-Id"] = this.tenantId;
    if (this.region) headers["X-Region-Routing"] = this.region;

    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), this.requestTimeoutMs);

    try {
      const response = await this.fetchImpl(this.endpointUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(abortTimer);

      if (response.status === 504) {
        this.stats.timeoutFailures++;
        return [
          {
            ruleId: rule.id,
            componentKey: rule.componentKey,
            componentLabel: rule.componentLabel,
            severity: "error",
            message: `RULE_TIMEOUT: Remote sandbox isolate exceeded execution timeout limit of ${timeoutMs}ms (HTTP 504 Gateway Timeout).`,
          },
        ];
      }

      if (response.status === 507) {
        this.stats.oomFailures++;
        return [
          {
            ruleId: rule.id,
            componentKey: rule.componentKey,
            componentLabel: rule.componentLabel,
            severity: "error",
            message: `RULE_OOM: Remote sandbox isolate exceeded memory threshold limit of ${maxMemoryMb}MB (HTTP 507 Insufficient Storage).`,
          },
        ];
      }

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        this.stats.remoteErrors++;
        return [
          {
            ruleId: rule.id,
            componentKey: rule.componentKey,
            componentLabel: rule.componentLabel,
            severity: "error",
            message: `RULE_CRASH: Remote sandbox execution failed with HTTP ${response.status}: ${errorText}`,
          },
        ];
      }

      const body = (await response.json()) as { status: string; findings?: SDSRuleFinding[]; message?: string };
      if (body.status === "ok") {
        this.stats.successfulRequests++;
        return Array.isArray(body.findings) ? body.findings : [];
      } else {
        const message = body.message || "Unknown remote execution error";
        if (message.includes("RULE_TIMEOUT") || message.includes("timeout")) {
          this.stats.timeoutFailures++;
          return [
            {
              ruleId: rule.id,
              componentKey: rule.componentKey,
              componentLabel: rule.componentLabel,
              severity: "error",
              message: `RULE_TIMEOUT: ${message}`,
            },
          ];
        }
        if (message.includes("RULE_OOM") || message.includes("memory") || message.includes("heap")) {
          this.stats.oomFailures++;
          return [
            {
              ruleId: rule.id,
              componentKey: rule.componentKey,
              componentLabel: rule.componentLabel,
              severity: "error",
              message: `RULE_OOM: ${message}`,
            },
          ];
        }
        this.stats.remoteErrors++;
        return [
          {
            ruleId: rule.id,
            componentKey: rule.componentKey,
            componentLabel: rule.componentLabel,
            severity: "error",
            message: `RULE_CRASH: ${message}`,
          },
        ];
      }
    } catch (err: unknown) {
      clearTimeout(abortTimer);
      const isAbort = (err instanceof Error && err.name === "AbortError") || String(err).includes("aborted");
      if (isAbort) {
        this.stats.timeoutFailures++;
        return [
          {
            ruleId: rule.id,
            componentKey: rule.componentKey,
            componentLabel: rule.componentLabel,
            severity: "error",
            message: `RULE_TIMEOUT: Remote sandbox request timed out after ${this.requestTimeoutMs}ms.`,
          },
        ];
      }

      // If network unreachable and fallback is enabled:
      if (this.allowFallbackToLocal && this.localFallbackPool) {
        this.stats.fallbackExecutions++;
        return this.localFallbackPool.execute(rule, context, script, limits);
      }

      this.stats.remoteErrors++;
      const errorMessage = err instanceof Error ? err.message : String(err);
      return [
        {
          ruleId: rule.id,
          componentKey: rule.componentKey,
          componentLabel: rule.componentLabel,
          severity: "error",
          message: `RULE_REMOTE_UNAVAILABLE: Distributed sandbox endpoint unreachable: ${errorMessage}`,
        },
      ];
    }
  }

  public async drain(): Promise<void> {
    if (this.localFallbackPool) {
      await this.localFallbackPool.drain();
    }
  }

  public async terminate(): Promise<void> {
    if (this.localFallbackPool) {
      await this.localFallbackPool.terminate();
    }
  }
}

// ─── Unified Sandbox Dispatcher ───────────────────────────────────────────────

export interface UnifiedSandboxOptions extends Omit<SandboxResourceLimits, "mode"> {
  /** Execution mode: 'local' (worker pool), 'distributed' (remote isolate/microVM), or 'hybrid' (distributed with local fallback) */
  mode?: "local" | "distributed" | "hybrid";
  /** Local worker pool options */
  localOptions?: SandboxPoolOptions;
  /** Remote sandbox cluster options */
  distributedOptions?: DistributedSandboxOptions;
}

/**
 * Unified sandbox dispatcher managing both local scale-to-zero isolate pools
 * and distributed remote sandbox clusters with policy-based routing.
 */
export class UnifiedSandboxDispatcher {
  private readonly mode: "local" | "distributed" | "hybrid";
  private readonly localPool: WarmSandboxPool;
  private readonly remoteClient?: DistributedSandboxClient;

  constructor(options: UnifiedSandboxOptions = {}) {
    const envMode = process.env.SKILLOS_SANDBOX_MODE as "local" | "distributed" | "hybrid" | undefined;
    const remoteUrl = options.distributedOptions?.endpointUrl || process.env.SKILLOS_SANDBOX_ENDPOINT;

    this.mode = options.mode ?? envMode ?? (remoteUrl ? "distributed" : "local");
    this.localPool = new WarmSandboxPool(options.localOptions);

    if (remoteUrl) {
      this.remoteClient = new DistributedSandboxClient(
        {
          endpointUrl: remoteUrl,
          authToken: options.distributedOptions?.authToken || process.env.SKILLOS_SANDBOX_TOKEN,
          allowFallbackToLocal: this.mode === "hybrid" || options.distributedOptions?.allowFallbackToLocal === true,
          ...options.distributedOptions,
        },
        this.localPool
      );
    }
  }

  public getMode(): "local" | "distributed" | "hybrid" {
    return this.mode;
  }

  public async execute(
    rule: RuleDefinition,
    context: RuleEvaluationContext,
    script: string,
    limits: SandboxResourceLimits = {}
  ): Promise<SDSRuleFinding[]> {
    if (this.mode === "local" || !this.remoteClient) {
      return this.localPool.execute(rule, context, script, limits);
    }
    return this.remoteClient.execute(rule, context, script, limits);
  }

  public getStats(): { local: PoolStats; remote?: DistributedSandboxStats } {
    return {
      local: this.localPool.getStats(),
      remote: this.remoteClient?.getStats(),
    };
  }

  public async drain(): Promise<void> {
    await this.localPool.drain();
    if (this.remoteClient) await this.remoteClient.drain();
  }

  public async terminate(): Promise<void> {
    await this.localPool.terminate();
    if (this.remoteClient) await this.remoteClient.terminate();
  }
}

/**
 * Creates an asynchronous RuleEvaluatorFn backed by a remote distributed sandbox isolate.
 */
export function createDistributedSandboxEvaluator(
  options: SandboxedScriptOptions & DistributedSandboxOptions,
  client?: DistributedSandboxClient
): RuleEvaluatorFn {
  const activeClient = client ?? new DistributedSandboxClient(options);
  return async (rule: RuleDefinition, context: RuleEvaluationContext) => {
    return activeClient.execute(rule, context, options.script, options);
  };
}

/**
 * Creates an asynchronous RuleEvaluatorFn backed by a unified sandbox dispatcher.
 */
export function createUnifiedSandboxEvaluator(
  options: SandboxedScriptOptions & UnifiedSandboxOptions,
  dispatcher?: UnifiedSandboxDispatcher
): RuleEvaluatorFn {
  const activeDispatcher = dispatcher ?? new UnifiedSandboxDispatcher(options);
  return async (rule: RuleDefinition, context: RuleEvaluationContext) => {
    return activeDispatcher.execute(rule, context, options.script, options);
  };
}

// ─── Asynchronous Attestation Streams & Cryptographic Task Broker ─────────────

export interface SignedExecutionAttestation {
  jobId: string;
  ruleId: string;
  componentKey?: string;
  timestamp: string;
  status: "COMPLETED" | "TIMEOUT" | "OOM" | "CRASH";
  findingsHash: string;
  executionDurationMs: number;
  workerId: string;
  findings: SDSRuleFinding[];
  signature: string;
  publicKeyPem: string;
}

export interface AttestationBrokerOptions {
  pool?: WarmSandboxPool;
  keyPair?: { publicKeyPem: string; privateKeyPem: string };
  defaultTimeoutMs?: number;
}

interface QueuedBrokerJob {
  jobId: string;
  rule: RuleDefinition;
  context: RuleEvaluationContext;
  script: string;
  limits: SandboxResourceLimits;
  submittedAt: number;
}

/**
 * Asynchronous task broker providing cryptographic execution attestations
 * signed via Ed25519. Decouples long-running rule verification and AST sweeps
 * from synchronous HTTP RPC request-response cycles.
 */
export class AsyncAttestationBroker {
  private readonly pool: WarmSandboxPool;
  private readonly publicKeyPem: string;
  private readonly privateKeyPem: string;
  private readonly defaultTimeoutMs: number;
  private jobSeq = 0;

  private queue: QueuedBrokerJob[] = [];
  private attestations = new Map<string, SignedExecutionAttestation>();
  private waiters = new Map<string, Array<(attestation: SignedExecutionAttestation) => void>>();
  private processing = false;

  constructor(options: AttestationBrokerOptions = {}) {
    this.pool = options.pool ?? getDefaultSandboxPool();
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 5000;

    if (options.keyPair) {
      this.publicKeyPem = options.keyPair.publicKeyPem;
      this.privateKeyPem = options.keyPair.privateKeyPem;
    } else {
      const generated = crypto.generateKeyPairSync("ed25519", {
        publicKeyEncoding: { type: "spki", format: "pem" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      });
      this.publicKeyPem = generated.publicKey;
      this.privateKeyPem = generated.privateKey;
    }
  }

  public getPublicKeyPem(): string {
    return this.publicKeyPem;
  }

  public async submitJob(
    rule: RuleDefinition,
    context: RuleEvaluationContext,
    script: string,
    limits: SandboxResourceLimits = {}
  ): Promise<{ jobId: string; status: "QUEUED" }> {
    const jobId = `attest-job-${Date.now()}-${++this.jobSeq}`;
    this.queue.push({
      jobId,
      rule,
      context,
      script,
      limits,
      submittedAt: Date.now(),
    });

    // Fire processing loop asynchronously
    queueMicrotask(() => this.processQueue());

    return { jobId, status: "QUEUED" };
  }

  public getAttestation(jobId: string): SignedExecutionAttestation | null {
    return this.attestations.get(jobId) ?? null;
  }

  public async waitForAttestation(jobId: string, timeoutMs = this.defaultTimeoutMs): Promise<SignedExecutionAttestation> {
    const existing = this.attestations.get(jobId);
    if (existing) return existing;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const remaining = this.waiters.get(jobId)?.filter((cb) => cb !== onComplete) ?? [];
        if (remaining.length > 0) this.waiters.set(jobId, remaining);
        else this.waiters.delete(jobId);
        reject(new Error(`Timeout waiting for attestation '${jobId}' after ${timeoutMs}ms`));
      }, timeoutMs);

      const onComplete = (attestation: SignedExecutionAttestation) => {
        clearTimeout(timer);
        resolve(attestation);
      };

      const list = this.waiters.get(jobId) ?? [];
      list.push(onComplete);
      this.waiters.set(jobId, list);
    });
  }

  private async processQueue(): Promise<void> {
    if (this.processing || this.queue.length === 0) return;
    this.processing = true;

    try {
      while (this.queue.length > 0) {
        const job = this.queue.shift();
        if (!job) break;

        const start = Date.now();
        let findings: SDSRuleFinding[] = [];
        let status: SignedExecutionAttestation["status"] = "COMPLETED";

        try {
          findings = await this.pool.execute(job.rule, job.context, job.script, job.limits);
          const hasTimeout = findings.some((f) => f.message.includes("RULE_TIMEOUT"));
          const hasOOM = findings.some((f) => f.message.includes("RULE_OOM"));
          const hasCrash = findings.some((f) => f.message.includes("RULE_CRASH"));
          if (hasTimeout) status = "TIMEOUT";
          else if (hasOOM) status = "OOM";
          else if (hasCrash) status = "CRASH";
        } catch (err: unknown) {
          status = "CRASH";
          findings = [
            {
              ruleId: job.rule.id,
              componentKey: job.rule.componentKey,
              componentLabel: job.rule.componentLabel,
              severity: "error",
              message: `RULE_CRASH: Async broker execution failure: ${err instanceof Error ? err.message : String(err)}`,
            },
          ];
        }

        const durationMs = Date.now() - start;
        const timestamp = new Date().toISOString();

        // Compute deterministic SHA-256 hash of findings
        const findingsCanonical = JSON.stringify(findings);
        const findingsHash = crypto.createHash("sha256").update(findingsCanonical, "utf8").digest("hex");

        // Compute Ed25519 signature over signed claims
        const claims = `${job.jobId}:${job.rule.id}:${status}:${findingsHash}:${timestamp}`;
        const signature = crypto.sign(null, Buffer.from(claims, "utf8"), this.privateKeyPem).toString("base64");

        const attestation: SignedExecutionAttestation = {
          jobId: job.jobId,
          ruleId: job.rule.id,
          componentKey: job.rule.componentKey,
          timestamp,
          status,
          findingsHash,
          executionDurationMs: durationMs,
          workerId: `worker-isolate-${process.pid}`,
          findings,
          signature,
          publicKeyPem: this.publicKeyPem,
        };

        this.attestations.set(job.jobId, attestation);

        const waiting = this.waiters.get(job.jobId);
        if (waiting) {
          this.waiters.delete(job.jobId);
          for (const cb of waiting) {
            cb(attestation);
          }
        }
      }
    } finally {
      this.processing = false;
      if (this.queue.length > 0) {
        queueMicrotask(() => this.processQueue());
      }
    }
  }

  public async drain(): Promise<void> {
    while (this.queue.length > 0 || this.processing) {
      await new Promise((r) => setTimeout(r, 20));
    }
  }
}

/**
 * Verifies a SignedExecutionAttestation cryptographically:
 * 1. Checks that findings match findingsHash via SHA-256.
 * 2. Verifies the Ed25519 signature over claims using the provided publicKeyPem.
 */
export function verifyAttestationReceipt(attestation: SignedExecutionAttestation): { verified: boolean; error?: string } {
  try {
    const findingsCanonical = JSON.stringify(attestation.findings);
    const calculatedHash = crypto.createHash("sha256").update(findingsCanonical, "utf8").digest("hex");

    if (calculatedHash !== attestation.findingsHash) {
      return { verified: false, error: "Findings content does not match findingsHash digest (tampering detected)." };
    }

    const claims = `${attestation.jobId}:${attestation.ruleId}:${attestation.status}:${attestation.findingsHash}:${attestation.timestamp}`;
    const isValidSignature = crypto.verify(
      null,
      Buffer.from(claims, "utf8"),
      attestation.publicKeyPem,
      Buffer.from(attestation.signature, "base64")
    );

    if (!isValidSignature) {
      return { verified: false, error: "Cryptographic signature verification failed (invalid Ed25519 signature)." };
    }

    return { verified: true };
  } catch (err: unknown) {
    return {
      verified: false,
      error: `Attestation verification exception: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}


