import "server-only";

import { guardGroundedAnswer, extractiveClaims } from "./hallucination-guard";
import type { GroundedAnswer } from "./grounded-types";
import { retrieveResearchEvidence } from "./research-evidence";
import { retrieveKenyaCuratedEvidence } from "./kenya-ground-truth";

import { hasPremiseNotFoundInResults } from "./research-premise-presence";

function summaryFromEvidence(evidence: GroundedAnswer["evidence"], index: number): string | null {
  const snippet = evidence[index]?.snippet.trim();
  if (!snippet) return null;
  return snippet.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ");
}

export function buildGroundedAnswer(
  question: string,
  industry: string | undefined,
  evidence: GroundedAnswer["evidence"],
  createdAt = new Date().toISOString(),
): GroundedAnswer {
  if (evidence.length === 0) {
    const emptyDraft = {
      status: "inconclusive" as const,
      question,
      industry,
      what: "Cannot verify: no supporting primary or web evidence was retrieved for this query.",
      why: "No verifiable sources matched the query terms or statutory references.",
      when: "No dated supporting sources were retrieved.",
      how: "Verify the premise, spelling, or statutory citation against an official primary source before acting.",
      evidence: [],
      claims: [],
      sectionEvidence: {
        what: [],
        why: [],
        when: [],
        how: [],
      },
      createdAt,
    };
    const guardedEmpty = guardGroundedAnswer(emptyDraft);
    return {
      ...emptyDraft,
      ...guardedEmpty,
      requiresCaution: true,
    };
  }

  const premiseNotFoundInResults = hasPremiseNotFoundInResults(question, evidence);
  const primarySummary = summaryFromEvidence(evidence, 0)!;
  const supportingSummary = summaryFromEvidence(evidence, 1);
  const datedEvidenceIndex = evidence.findIndex((item) => Boolean(item.publishedAt));
  const freshnessEvidence = datedEvidenceIndex >= 0 ? evidence[datedEvidenceIndex] : null;
  const draft = {
    status: premiseNotFoundInResults ? "inconclusive" as const : "evidence_retrieved" as const,
    question,
    industry,
    what: premiseNotFoundInResults
      ? `Cannot verify: the named or numeric premise in your question was not found in the retrieved sources. Closest retrieved context: ${primarySummary}`
      : primarySummary,
    why: supportingSummary ?? "Only one relevant source was retrieved. It does not independently establish the reason, cause, or rationale behind this question.",
    when: freshnessEvidence?.publishedAt
      ? `The dated supporting source was published on ${freshnessEvidence.publishedAt}. Confirm that its rules, guidance, or facts remain current before relying on it.`
      : "None of the retrieved sources includes a publication date. Do not assume this information is current without checking the source directly.",
    how: premiseNotFoundInResults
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
  if (!premiseNotFoundInResults) return { ...draft, ...guarded };

  return {
    ...draft,
    ...guarded,
    requiresCaution: true,
    limitations: [
      ...guarded.limitations,
      "The question contains a named or numeric premise that was not found in the retrieved evidence. Verify the premise against a primary source before relying on this result.",
    ],
  };
}

export async function answerQuestion(question: string, industry?: string): Promise<GroundedAnswer> {
  const hasCuratedKenya = retrieveKenyaCuratedEvidence(question).length > 0;
  if (!process.env.TAVILY_API_KEY && !hasCuratedKenya) {
    throw new Error("TAVILY_API_KEY is not configured. Answer Studio requires a research provider to retrieve evidence.");
  }

  let evidence: GroundedAnswer["evidence"];
  try {
    evidence = await retrieveResearchEvidence(question, industry);
  } catch {
    throw new Error("Research could not retrieve evidence. No answer was generated.");
  }

  return buildGroundedAnswer(question, industry, evidence);
}
