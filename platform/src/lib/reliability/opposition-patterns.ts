import type { OppositionPatternMatch, OppositionPatternResult, ExtractedClaim } from "./types";

interface OppositionRule {
  patternA: RegExp;
  patternB: RegExp;
  severity: "high" | "medium" | "low";
  description: string;
}

const OPPOSITION_RULES: OppositionRule[] = [
  {
    patternA: /\b(?:is|are|was|were)\s+(?:required|mandatory|obligatory)\b/i,
    patternB: /\b(?:is|are|was|were)\s+(?:optional|voluntary|discretionary|not required)\b/i,
    severity: "high",
    description: "Mandatory and optional terms appear in opposing claims; verify the scopes manually.",
  },
  {
    patternA: /\b(?:permitted|allowed|authorized|legal)\b/i,
    patternB: /\b(?:prohibited|forbidden|illegal|banned|not allowed)\b/i,
    severity: "high",
    description: "Permission and prohibition terms appear in opposing claims; verify the scopes manually.",
  },
  {
    patternA: /\b(?:increased|growth|surge|expanded|grew)\b/i,
    patternB: /\b(?:decreased|decline|drop|contracted|fell)\b/i,
    severity: "medium",
    description: "Increase and decrease terms appear in separate claims; check whether they refer to the same measure and period.",
  },
  {
    patternA: /\b(?:always|all|every|unanimously)\b/i,
    patternB: /\b(?:never|none|zero|no)\b/i,
    severity: "high",
    description: "Universal and exclusion terms appear in separate claims; verify their subjects and scopes manually.",
  },
];

/**
 * Looks for a small set of opposing keyword patterns. Matches are review
 * candidates only; this does not understand scope or establish contradictions.
 */
export function findOppositionPatternCandidates(claims: ExtractedClaim[]): OppositionPatternResult {
  const candidates: OppositionPatternMatch[] = [];

  for (let i = 0; i < claims.length; i++) {
    for (let j = i + 1; j < claims.length; j++) {
      const claimA = claims[i].text;
      const claimB = claims[j].text;

      for (const rule of OPPOSITION_RULES) {
        const matchesAB = rule.patternA.test(claimA) && rule.patternB.test(claimB);
        const matchesBA = rule.patternA.test(claimB) && rule.patternB.test(claimA);

        if (matchesAB || matchesBA) {
          candidates.push({
            textA: claimA,
            textB: claimB,
            patternStrength: rule.severity,
            explanation: rule.description,
          });
        }
      }
    }
  }

  return {
    hasCandidates: candidates.length > 0,
    candidates,
  };
}
