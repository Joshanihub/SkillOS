import "server-only";

import { guardGroundedAnswer, extractiveClaims } from "./hallucination-guard";
import { TavilyResearchProvider } from "./research";
import type { GroundedAnswer } from "./grounded-types";

function summaryFromEvidence(evidence: GroundedAnswer["evidence"], index: number): string | null {
  const snippet = evidence[index]?.snippet.trim();
  if (!snippet) return null;
  return snippet.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ");
}

export async function answerQuestion(question: string, industry?: string): Promise<GroundedAnswer> {
  const evidence = await new TavilyResearchProvider().search([question, industry].filter(Boolean).join(" — "));
  if (evidence.length === 0) {
    throw new Error("No research evidence was returned, so SkillOS did not generate an answer.");
  }

  const createdAt = new Date().toISOString();
  const primarySummary = summaryFromEvidence(evidence, 0)!;
  const supportingSummary = summaryFromEvidence(evidence, 1);
  const datedEvidenceIndex = evidence.findIndex((item) => Boolean(item.publishedAt));
  const freshnessEvidence = datedEvidenceIndex >= 0 ? evidence[datedEvidenceIndex] : null;
  const draft = {
    question,
    industry,
    what: primarySummary,
    why: supportingSummary ?? "Only one relevant source was retrieved. It does not independently establish the reason, cause, or rationale behind this question.",
    when: freshnessEvidence?.publishedAt
      ? `The dated supporting source was published on ${freshnessEvidence.publishedAt}. Confirm that its rules, guidance, or facts remain current before relying on it.`
      : "None of the retrieved sources includes a publication date. Do not assume this information is current without checking the source directly.",
    how: "Open the linked evidence, confirm it applies to your location and situation, and resolve the listed limitations before making a decision or taking action.",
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
  return { ...draft, ...guardGroundedAnswer(draft) };
}
