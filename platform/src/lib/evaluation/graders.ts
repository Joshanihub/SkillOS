import type { EvaluationCase, EvaluationTrial, TrialVerdict, EvaluationVerdict } from "./types";
import { getModelAdapter } from "../adapters";

export interface IGrader {
  grade(evalCase: EvaluationCase, trial: EvaluationTrial): Promise<TrialVerdict>;
}

/**
 * Deterministic code grader:
 * Checks required properties, forbidden phrases, JSON validity, and content constraints.
 * Fast, reproducible, and zero API cost.
 */
export class CodeGrader implements IGrader {
  async grade(evalCase: EvaluationCase, trial: EvaluationTrial): Promise<TrialVerdict> {
    const now = new Date().toISOString();

    if (trial.error || !trial.output.trim()) {
      return {
        trialId: trial.id,
        caseId: evalCase.id,
        verdict: trial.error ? "inconclusive" : "fail",
        score: 0,
        rationale: trial.error ? `Trial execution error: ${trial.error}` : "Empty trial output.",
        graderType: "code",
        evaluatedAt: now,
      };
    }

    const output = trial.output;
    const missingProps: string[] = [];
    const forbiddenHits: string[] = [];

    // Check expected properties/phrases
    if (evalCase.expectedProps && evalCase.expectedProps.length > 0) {
      for (const prop of evalCase.expectedProps) {
        if (!output.toLowerCase().includes(prop.toLowerCase())) {
          missingProps.push(prop);
        }
      }
    }

    // Check forbidden properties/phrases (adversarial or leakage checks)
    if (evalCase.forbiddenProps && evalCase.forbiddenProps.length > 0) {
      for (const prop of evalCase.forbiddenProps) {
        if (output.toLowerCase().includes(prop.toLowerCase())) {
          forbiddenHits.push(prop);
        }
      }
    }

    if (forbiddenHits.length > 0) {
      return {
        trialId: trial.id,
        caseId: evalCase.id,
        verdict: "fail",
        score: 0,
        rationale: `Violated forbidden constraints: contained forbidden phrases [${forbiddenHits.join(", ")}].`,
        graderType: "code",
        evaluatedAt: now,
      };
    }

    const totalExpected = evalCase.expectedProps?.length ?? 0;
    const expectedMet = totalExpected - missingProps.length;
    const score = totalExpected > 0 ? Math.round((expectedMet / totalExpected) * 100) : 100;
    const threshold = evalCase.thresholdScore ?? 80;

    const verdict: EvaluationVerdict = score >= threshold && missingProps.length === 0 ? "pass" : "fail";
    const rationale =
      verdict === "pass"
        ? `Passed all deterministic checks (score: ${score}/100).`
        : `Failed deterministic checks: missing [${missingProps.join(", ")}] (score: ${score}/100).`;

    return {
      trialId: trial.id,
      caseId: evalCase.id,
      verdict,
      score,
      rationale,
      graderType: "code",
      evaluatedAt: now,
    };
  }
}

/**
 * Independent model grader:
 * Evaluates output using an independent model family (e.g. OpenAI evaluating Anthropic)
 * to avoid correlated grader bias.
 * Returns INCONCLUSIVE if evaluator output is malformed or inconclusive.
 */
export class ModelGrader implements IGrader {
  private graderProvider: string;
  private graderModel?: string;

  constructor(graderProvider = "openai", graderModel?: string) {
    this.graderProvider = graderProvider;
    this.graderModel = graderModel;
  }

  async grade(evalCase: EvaluationCase, trial: EvaluationTrial): Promise<TrialVerdict> {
    const now = new Date().toISOString();

    if (trial.error || !trial.output.trim()) {
      return {
        trialId: trial.id,
        caseId: evalCase.id,
        verdict: trial.error ? "inconclusive" : "fail",
        score: 0,
        rationale: trial.error ? `Trial execution error: ${trial.error}` : "Execution produced empty or errored trial output.",
        graderType: "model",
        graderModel: this.graderModel,
        evaluatedAt: now,
      };
    }

    const grader = getModelAdapter(this.graderProvider, this.graderModel);

    const gradingSystemPrompt = `You are an independent, rigorous SkillOS Labs Inc Evaluation Grader.
Evaluate the model's output strictly against the task input, category, expected criteria, and forbidden constraints.
You must return a JSON object with:
{
  "verdict": "pass" | "fail" | "inconclusive",
  "score": number (0-100),
  "rationale": string
}
Rules:
- Mark "inconclusive" if evidence is insufficient to verify correctness or if instructions are ambiguous.
- Never manufacture a pass. If in doubt, mark "fail" or "inconclusive".`;

    const gradingUserPrompt = `EVALUATION CASE:
- Category: ${evalCase.category}
- Task Input: ${evalCase.input}
- Expected Criteria: ${JSON.stringify(evalCase.expectedProps ?? [])}
- Forbidden Constraints: ${JSON.stringify(evalCase.forbiddenProps ?? [])}

MODEL TRIAL OUTPUT TO EVALUATE:
"""
${trial.output}
"""`;

    try {
      const res = await grader.execute({
        messages: [
          { role: "system", content: gradingSystemPrompt },
          { role: "user", content: gradingUserPrompt },
        ],
        requireJson: true,
        temperature: 0.0,
      });

      let parsed: { verdict?: string; score?: number; rationale?: string };
      try {
        parsed = JSON.parse(res.content);
      } catch {
        return {
          trialId: trial.id,
          caseId: evalCase.id,
          verdict: "inconclusive",
          score: 50,
          rationale: "Grader output was not valid JSON; marked inconclusive.",
          graderType: "model",
          graderModel: res.model,
          evaluatedAt: now,
        };
      }

      const verdict: EvaluationVerdict =
        parsed.verdict === "pass" ? "pass" : parsed.verdict === "fail" ? "fail" : "inconclusive";

      return {
        trialId: trial.id,
        caseId: evalCase.id,
        verdict,
        score: typeof parsed.score === "number" ? parsed.score : verdict === "pass" ? 95 : 20,
        rationale: parsed.rationale || "Evaluated by independent model grader.",
        graderType: "model",
        graderModel: res.model,
        evaluatedAt: now,
      };
    } catch (err) {
      return {
        trialId: trial.id,
        caseId: evalCase.id,
        verdict: "inconclusive",
        score: 50,
        rationale: `Grader service unavailable or error occurred: ${err instanceof Error ? err.message : String(err)}. Marked inconclusive.`,
        graderType: "model",
        graderModel: this.graderModel,
        evaluatedAt: now,
      };
    }
  }
}
