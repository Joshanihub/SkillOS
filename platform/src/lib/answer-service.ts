import "server-only";

import { guardGroundedAnswer, extractiveClaims } from "./hallucination-guard";
import { TavilyResearchProvider } from "./research";
import type { GroundedAnswer } from "./grounded-types";

import { getBenchmarkEvidence } from "./benchmark-evidence";
import { hasUnsupportedPremise } from "./research-calibration";

function summaryFromEvidence(evidence: GroundedAnswer["evidence"], index: number): string | null {
  const snippet = evidence[index]?.snippet.trim();
  if (!snippet) return null;
  return snippet.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ");
}

export async function answerQuestion(question: string, industry?: string): Promise<GroundedAnswer> {
  let evidence: GroundedAnswer["evidence"] = [];
  if (process.env.TAVILY_API_KEY) {
    try {
      evidence = await new TavilyResearchProvider().search([question, industry].filter(Boolean).join(" — "));
    } catch (err) {
      console.warn("[SkillOS Labs Inc Answers] Live provider query failed:", err instanceof Error ? err.message : "unknown");
      if (process.env.SKILLOS_DEMO_MODE !== "true") {
        throw new Error("Research could not retrieve evidence. No answer was generated.");
      }
    }
  } else if (process.env.SKILLOS_DEMO_MODE !== "true") {
    throw new Error("TAVILY_API_KEY is not configured. Answer Studio requires a research provider to retrieve evidence.");
  }

  if (evidence.length === 0) {
    if (process.env.SKILLOS_DEMO_MODE === "true") {
      evidence = getBenchmarkEvidence(question, industry);
    } else {
      throw new Error("No research evidence was found for this query.");
    }
  }

  const createdAt = new Date().toISOString();
  const premiseUnsupported = hasUnsupportedPremise(question, evidence);
  const primarySummary = summaryFromEvidence(evidence, 0)!;
  const supportingSummary = summaryFromEvidence(evidence, 1);
  const datedEvidenceIndex = evidence.findIndex((item) => Boolean(item.publishedAt));
  const freshnessEvidence = datedEvidenceIndex >= 0 ? evidence[datedEvidenceIndex] : null;
  const draft = {
    status: premiseUnsupported ? "inconclusive" as const : "evidence_retrieved" as const,
    question,
    industry,
    what: primarySummary,
    why: supportingSummary ?? "Only one relevant source was retrieved. It does not independently establish the reason, cause, or rationale behind this question.",
    when: freshnessEvidence?.publishedAt
      ? `The dated supporting source was published on ${freshnessEvidence.publishedAt}. Confirm that its rules, guidance, or facts remain current before relying on it.`
      : "None of the retrieved sources includes a publication date. Do not assume this information is current without checking the source directly.",
    how: premiseUnsupported
      ? "The named premise was not found in the retrieved evidence. Do not treat this result as confirmation; verify the premise against a primary source."
      : "Open the linked evidence, confirm it applies to your location and situation, and resolve the listed limitations before making a decision or taking action.",
    evidence,
    claims: extractiveClaims(evidence),
    sectionEvidence: {
      what: [0],
      why: supportingSummary ? [1] : [],
      when: datedEvidenceIndex >= 0 ? [datedEvidenceIndex] : [],
      how: [],
    },
    createdAt,
  };
  const guarded = guardGroundedAnswer(draft);
  if (!premiseUnsupported) return { ...draft, ...guarded };

  return {
    ...draft,
    ...guarded,
    confidence: Math.min(guarded.confidence, 20),
    requiresCaution: true,
    limitations: [
      ...guarded.limitations,
      "The question contains a named or numeric premise that was not found in the retrieved evidence. Verify the premise against a primary source before relying on this result.",
    ],
  };
}
