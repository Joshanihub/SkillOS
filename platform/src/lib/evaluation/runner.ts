import type {
  EvaluationCase,
  EvaluationTrial,
  EvaluationRun,
  TrialVerdict,
  EvaluationVerdict,
} from "./types";
import { CodeGrader, ModelGrader, type IGrader } from "./graders";
import { getModelAdapter, type ModelAdapter } from "../adapters";

export interface EvaluationRunnerOptions {
  kValue?: number; // Minimum 3, default: 3
  modelProvider?: string; // Explicit real model under test (e.g. "anthropic")
  modelName?: string;
  graderProvider?: string; // Independent real grader family (e.g. "openai")
  systemPrompt?: string;
  /** Test-only seam. Production callers must select a configured provider. */
  modelAdapter?: ModelAdapter;
}

export class EvaluationRunner {
  private codeGrader = new CodeGrader();
  private modelGrader: ModelGrader;
  private options: Omit<Required<EvaluationRunnerOptions>, "modelAdapter"> & { modelAdapter?: ModelAdapter };

  constructor(options?: EvaluationRunnerOptions) {
    this.options = {
      kValue: Math.max(3, options?.kValue ?? 3),
      modelProvider: options?.modelProvider || "",
      modelName: options?.modelName || "default-model",
      graderProvider: options?.graderProvider || "openai",
      systemPrompt: options?.systemPrompt || "",
      modelAdapter: options?.modelAdapter,
    };
    if (!this.options.modelProvider && !this.options.modelAdapter) {
      throw new Error("EvaluationRunner requires an explicitly configured model provider; no simulated model is available.");
    }
    this.modelGrader = new ModelGrader(this.options.graderProvider);
  }

  async runEvaluation(cases: EvaluationCase[]): Promise<EvaluationRun> {
    const runId = `eval_run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const skillId = cases[0]?.skillId || "unknown_skill";
    const skillVersion = cases[0]?.skillVersion || "1.0.0";
    const startedAt = new Date().toISOString();

    const trials: EvaluationTrial[] = [];
    const verdicts: TrialVerdict[] = [];

    const generator = this.options.modelAdapter ?? getModelAdapter(this.options.modelProvider, this.options.modelName);

    let casesPassingAllK = 0;
    let casesPassingAtLeastOne = 0;

    for (const evalCase of cases) {
      const caseTrialVerdicts: TrialVerdict[] = [];

      for (let trialIdx = 1; trialIdx <= this.options.kValue; trialIdx++) {
        const trialId = `trial_${evalCase.id}_k${trialIdx}_${Date.now()}`;
        const trialStart = Date.now();

        let output = "";
        let error: string | undefined;
        let tokensUsed = 0;
        let resolvedModel = "unresolved";

        try {
          const messages = [];
          if (this.options.systemPrompt) {
            messages.push({ role: "system" as const, content: this.options.systemPrompt });
          }
          messages.push({ role: "user" as const, content: evalCase.input });

          const res = await generator.execute({
            messages,
            temperature: 0.2,
          });

          output = res.content;
          tokensUsed = res.tokensUsed.total;
          // Record the provider-confirmed model identifier. The configured
          // preference can be absent or an alias; a receipt must not claim a
          // model that the provider did not actually return.
          resolvedModel = res.model;
        } catch (err) {
          error = err instanceof Error ? err.message : String(err);
        }

        const durationMs = Date.now() - trialStart;

        // Immutably record trial
        const trial: EvaluationTrial = {
          id: trialId,
          caseId: evalCase.id,
          skillVersion: evalCase.skillVersion,
          model: resolvedModel,
          configuration: { ...evalCase.environment, kIndex: trialIdx },
          toolCalls: [],
          output,
          durationMs,
          tokensUsed,
          error,
          timestamp: new Date().toISOString(),
        };
        trials.push(trial);

        // Grade trial
        const grader: IGrader = evalCase.grader === "code" ? this.codeGrader : this.modelGrader;
        const verdict = await grader.grade(evalCase, trial);
        verdicts.push(verdict);
        caseTrialVerdicts.push(verdict);
      }

      // Compute pass^k and pass@k for this case
      const allPassed = caseTrialVerdicts.every((v) => v.verdict === "pass");
      const anyPassed = caseTrialVerdicts.some((v) => v.verdict === "pass");

      if (allPassed) casesPassingAllK++;
      if (anyPassed) casesPassingAtLeastOne++;
    }

    const totalCases = cases.length;
    // Primary Metric: pass^k
    const passToTheK = totalCases > 0 ? casesPassingAllK / totalCases : 0;
    // Secondary Metric: pass@k
    const passAtK = totalCases > 0 ? casesPassingAtLeastOne / totalCases : 0;

    // Determine final verdict
    let finalVerdict: EvaluationVerdict = "pass";
    const hasFailures = verdicts.some((v) => v.verdict === "fail");
    const hasInconclusive = verdicts.some((v) => v.verdict === "inconclusive");

    if (hasFailures) {
      finalVerdict = "fail";
    } else if (hasInconclusive) {
      finalVerdict = "inconclusive";
    } else if (passToTheK >= 1.0) {
      finalVerdict = "pass";
    } else {
      finalVerdict = "fail";
    }

    return {
      id: runId,
      skillId,
      skillVersion,
      status: "complete",
      finalVerdict,
      passToTheK,
      passAtK,
      kValue: this.options.kValue,
      totalCases,
      casesPassingAllK,
      casesPassingAtLeastOne,
      trials,
      verdicts,
      startedAt,
      completedAt: new Date().toISOString(),
    };
  }
}
