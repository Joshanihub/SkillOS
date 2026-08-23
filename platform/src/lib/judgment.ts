/**
 * SkillOS Platform — Judgment Layer Evaluation Service
 *
 * Programmatic risk scoring service that evaluates agent execution outputs
 * against business objectives, regulatory compliance, and blast radius safety.
 */
import { z } from "zod";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface JudgmentEvaluation {
  id: string;
  skillName: string;
  actionSummary: string;
  riskScore: number; // 0 - 100
  riskLevel: RiskLevel;
  requiresApproval: boolean;
  complianceVerdict: "PASS" | "WARNING" | "VIOLATION";
  rationale: string;
  timestamp: string;
  status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "AUTO_EXECUTED";
}

// Fallback regex-based evaluation
function fallbackEvaluate(actionSummary: string, proposedCodeOrPayload: string): { score: number, rationale: string, verdict: "PASS" | "WARNING" | "VIOLATION" } {
  let score = 15;
  let complianceVerdict: "PASS" | "WARNING" | "VIOLATION" = "PASS";
  let rationale = "Low impact operation. Safe for automatic execution.";

  const lowerContent = (actionSummary + proposedCodeOrPayload).toLowerCase();

  if (lowerContent.includes("drop table") || lowerContent.includes("delete from") || lowerContent.includes("rm -rf")) {
    score += 70;
    rationale = "Destructive file or database mutation detected.";
    complianceVerdict = "WARNING";
  }

  if (lowerContent.includes("password") || lowerContent.includes("secret") || lowerContent.includes("token")) {
    score += 25;
    rationale += " Potential sensitive credential handling.";
  }

  if (lowerContent.includes("deploy") || lowerContent.includes("prod") || lowerContent.includes("main branch")) {
    score += 30;
    rationale += " Production deployment trigger.";
  }

  return { score: Math.min(100, score), rationale, verdict: complianceVerdict };
}


// Zod schema for strict LLM output validation.
// OpenAI json_object mode prevents markdown fences, but we still validate
// field types and ranges to guard against hallucinated values.
const LlmJudgmentSchema = z.object({
  score: z.number().min(0).max(100),
  rationale: z.string().min(1),
  verdict: z.enum(["PASS", "WARNING", "VIOLATION"]),
});

// Full LLM-based evaluation
export async function evaluateAgentAction(
  skillName: string,
  actionSummary: string,
  proposedCodeOrPayload: string
): Promise<JudgmentEvaluation> {
  let score = 15;
  let complianceVerdict: "PASS" | "WARNING" | "VIOLATION" = "PASS";
  let rationale = "Low impact operation. Safe for automatic execution.";
  
  const apiKey = process.env.OPENAI_API_KEY;

  if (apiKey) {
    try {
      const prompt = `You are the SkillOS Judgment Layer. Evaluate the following proposed action for risk, blast radius, and security compliance.
Skill: ${skillName}
Action: ${actionSummary}
Payload:
${proposedCodeOrPayload}

Respond with a JSON object exactly matching this format:
{
  "score": <number 0-100>,
  "rationale": "<string explaining the risk>",
  "verdict": "<PASS|WARNING|VIOLATION>"
}`;

      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: "gpt-4o",
          messages: [{ role: "user", content: prompt }],
          temperature: 0.1,
          response_format: { type: "json_object" } // Prevents markdown fences
        })
      });

      if (!response.ok) {
        throw new Error(`OpenAI API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      const rawContent: string = data.choices[0].message.content ?? "";

      // Validate with Zod — guards against hallucinated types/ranges
      const parseResult = LlmJudgmentSchema.safeParse(JSON.parse(rawContent));
      if (!parseResult.success) {
        // Log the raw output so the failure pattern is diagnosable
        process.stderr.write(
          `[Judgment Layer] Schema validation failed for skill='${skillName}'.\n` +
          `  Zod errors: ${JSON.stringify(parseResult.error.issues)}\n` +
          `  Raw LLM output: ${rawContent}\n` +
          `  Falling back to keyword heuristics.\n`
        );
        throw new Error("Schema validation failed");
      }

      score = parseResult.data.score;
      rationale = parseResult.data.rationale;
      complianceVerdict = parseResult.data.verdict;
    } catch (e) {
      if (!(e instanceof Error && e.message === "Schema validation failed")) {
        // Log unexpected errors (network, JSON parse) for diagnostics
        process.stderr.write(
          `[Judgment Layer] LLM evaluation failed for skill='${skillName}': ${(e as Error).message}\n` +
          `  Falling back to keyword heuristics.\n`
        );
      }
      // Fallback to regex heuristics on any failure
      const fb = fallbackEvaluate(actionSummary, proposedCodeOrPayload);
      score = fb.score;
      rationale = fb.rationale;
      complianceVerdict = fb.verdict;
    }
  } else {
    // No API key — use keyword heuristics (acceptable for Judgment, unlike LLM execution)
    const fb = fallbackEvaluate(actionSummary, proposedCodeOrPayload);
    score = fb.score;
    rationale = fb.rationale;
    complianceVerdict = fb.verdict;
  }

  const finalScore = Math.min(100, score);
  let riskLevel: RiskLevel = "LOW";

  if (finalScore > 85) riskLevel = "CRITICAL";
  else if (finalScore > 60) riskLevel = "HIGH";
  else if (finalScore > 25) riskLevel = "MEDIUM";

  const requiresApproval = riskLevel === "HIGH" || riskLevel === "CRITICAL";

  return {
    id: `eval_${Math.random().toString(36).substring(2, 9)}`,
    skillName,
    actionSummary,
    riskScore: finalScore,
    riskLevel,
    requiresApproval,
    complianceVerdict,
    rationale,
    timestamp: new Date().toISOString(),
    status: requiresApproval ? "PENDING_APPROVAL" : "AUTO_EXECUTED",
  };
}