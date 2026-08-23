import "server-only";

import { guardGroundedAnswer, extractiveClaims } from "./hallucination-guard";
import { TavilyResearchProvider } from "./research";
import type { GroundedAnswer } from "./grounded-types";

function sectionFromEvidence(evidence: GroundedAnswer["evidence"], fallback: string): string {
  return evidence[0]?.snippet.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ") || fallback;
}

export async function answerQuestion(question: string, industry?: string): Promise<GroundedAnswer> {
  const evidence = await new TavilyResearchProvider().search([question, industry].filter(Boolean).join(" — "));
  const createdAt = new Date().toISOString();
  const draft = {
    question,
    industry,
    what: sectionFromEvidence(evidence, "No evidence was retrieved for this question."),
    why: evidence[1] ? sectionFromEvidence(evidence.slice(1), "The available sources do not establish a reason.") : "The available sources do not establish a reason.",
    when: "Use the dated sources below to determine whether this information is current for your context.",
    how: "Review the cited material, confirm applicability to your setting, then act only after resolving the listed limitations.",
    evidence,
    claims: extractiveClaims(evidence),
    createdAt,
  };
  return { ...draft, ...guardGroundedAnswer(draft) };
}
