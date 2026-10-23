import type { EvidenceRecord, GroundedAnswer, GroundedClaim } from "./grounded-types";

const HIGH_STAKES = /\b(health|medical|medicine|clinical|drug|dosage|dose|medication|pharmaceutical|pharmacy|prescription|patient|disease|treatment|therapy|symptom|diagnosis|adverse|interaction|contraindication|toxicity|warfarin|ibuprofen|aspirin|nsaid|anticoagulant|antibiotic|legal|law|lawsuit|statute|compliance|regulatory|covenant|gdpr|dpa|hipaa|financial|finance|investment|tax|regulation|equity|banking)\b/i;

export function guardGroundedAnswer(input: Omit<GroundedAnswer, "status" | "limitations" | "requiresCaution" | "sectionEvidence">): Pick<GroundedAnswer, "limitations" | "requiresCaution" | "claims"> {
  const evidence = input.evidence;
  const hasEvidence = (claim: GroundedClaim): boolean => claim.evidenceIndexes.length > 0
    && claim.evidenceIndexes.every((index) => Number.isInteger(index) && index >= 0 && index < evidence.length);
  const ungroundedClaims = input.claims.filter((claim) => !hasEvidence(claim));
  const inferredClaims = input.claims.filter((claim) => claim.status === "inferred");
  const isHighStakes = HIGH_STAKES.test(`${input.question} ${input.industry ?? ""}`);
  const limitations: string[] = ["Retrieved excerpts are linked to their source pages; SkillOS does not independently verify whether the claims are true or applicable."];

  if (!evidence.length) limitations.push("No evidence was retrieved, so this result cannot support a conclusion.");
  if (ungroundedClaims.length) limitations.push(`${ungroundedClaims.length} claim${ungroundedClaims.length === 1 ? " does" : "s do"} not point to retrieved evidence.`);
  if (inferredClaims.length) limitations.push(`${inferredClaims.length} claim${inferredClaims.length === 1 ? " is" : "s are"} inferred rather than directly supported by a source.`);
  if (isHighStakes) limitations.push("This is a high-stakes topic. Use primary sources and qualified professional advice before acting.");

  return {
    claims: input.claims,
    limitations,
    requiresCaution: isHighStakes || evidence.length === 0 || ungroundedClaims.length > 0 || inferredClaims.length > 0,
  };
}

export function extractiveClaims(evidence: EvidenceRecord[]): GroundedClaim[] {
  return evidence.slice(0, 4).map((item, index) => {
    const cleaned = item.snippet
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !/^(?:menu|home|search|sign in|log in|subscribe|copyright|ภาษา|中文|日本語)\b/i.test(line))
      .join(" ");
    const raw = cleaned.split(/(?<=[.!?])\s+/)[0]?.trim() || cleaned;
    const isHedged = /^(?:it has been (?:stated|reported|claimed|suggested)|some (?:authors|studies) (?:suggest|report)|historically,|purportedly,|allegedly,|according to (?:some|unnamed))/i.test(raw);
    return {
      content: raw,
      status: isHedged ? ("inferred" as const) : ("cited" as const),
      evidenceIndexes: [index],
    };
  });
}

