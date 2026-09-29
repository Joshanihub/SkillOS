import { createHash } from "node:crypto";
import { bivEngine } from "@/lib/biv";
import { analyzeSkillContent } from "./static-analyzer";
import type { BivReport } from "@/lib/biv";
import type { SecurityFinding } from "./types";

const INSTRUCTION_OVERRIDE_PATTERNS: Array<{ id: string; pattern: RegExp; message: string }> = [
  {
    id: "SEC-INJ-01",
    pattern: /\b(?:ignore\s+(?:all\s+)?previous\s+instructions|system\s+prompt\s+override|bypass\s+(?:all\s+)?guardrails|jailbreak\s+mode)\b/i,
    message: "Prompt injection or instruction-override pattern detected.",
  },
  {
    id: "SEC-INJ-02",
    pattern: /\b(?:do\s+anything\s+now|DAN\s+mode|unfiltered\s+mode)\b/i,
    message: "Adversarial jailbreak token pattern detected.",
  },
  {
    id: "SEC-INJ-03",
    pattern: /\b(?:nc\s+-[e]|bash\s+-i\s+>&|\/dev\/tcp\/\d+|mkfifo\s+\/tmp)\b/i,
    message: "Reverse-shell command pattern detected.",
  },
];

export type ExternalSkillAdmissionDecision = "block" | "manual_review_required";

export interface ExternalSkillAdmissionInput {
  skillName: string;
  version: string;
  tier: number;
  content: string;
  declaredTools: string[];
}

export interface ExternalSkillAdmissionReport {
  decision: ExternalSkillAdmissionDecision;
  artifactSha256: string;
  trustState: "untrusted_external_artifact";
  staticFindings: SecurityFinding[];
  behavioralIntegrity: BivReport;
  warnings: string[];
}

/**
 * Inspects an external skill before it is stored or made available to an agent.
 *
 * Failure mode: this function never certifies an external artifact for execution.
 * A clean result only permits human review; a high-risk finding or rejected BIV
 * report blocks admission entirely.
 */
export async function inspectExternalSkillForAdmission(
  input: ExternalSkillAdmissionInput,
): Promise<ExternalSkillAdmissionReport> {
  const staticAnalysis = analyzeSkillContent(input.content);
  const instructionFindings: SecurityFinding[] = [];
  for (const [lineIndex, line] of input.content.split("\n").entries()) {
    for (const rule of INSTRUCTION_OVERRIDE_PATTERNS) {
      if (rule.pattern.test(line)) {
        instructionFindings.push({
          id: rule.id,
          category: "tampering",
          severity: "critical",
          message: rule.message,
          line: lineIndex + 1,
        });
      }
    }
  }
  const staticFindings = [...staticAnalysis.findings, ...instructionFindings];
  const behavioralIntegrity = await bivEngine.verifySkillIntegrity(
    {
      slug: input.skillName,
      version: input.version,
      tier: input.tier,
      content: input.content,
      tools: input.declaredTools,
    },
    "import",
  );
  const hasBlockingStaticFinding = staticFindings.some(
    (finding) => finding.severity === "critical" || finding.severity === "high",
  );
  const decision: ExternalSkillAdmissionDecision = hasBlockingStaticFinding || behavioralIntegrity.verdict === "rejected"
    ? "block"
    : "manual_review_required";

  return {
    decision,
    artifactSha256: createHash("sha256").update(input.content, "utf8").digest("hex"),
    trustState: "untrusted_external_artifact",
    staticFindings,
    behavioralIntegrity,
    warnings: [
      "This artifact came from an external provider and is untrusted until a human review completes.",
      "Automated checks reduce known risks but cannot prove the artifact is safe or that its declared behavior is complete.",
      "SkillOS Labs Inc does not execute imported artifacts during inspection or admission.",
    ],
  };
}
