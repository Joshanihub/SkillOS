import type { ContradictionPair, ContradictionResult, ExtractedClaim } from "./types";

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
    description: "Mandatory requirement contradicts optional designation.",
  },
  {
    patternA: /\b(?:permitted|allowed|authorized|legal)\b/i,
    patternB: /\b(?:prohibited|forbidden|illegal|banned|not allowed)\b/i,
    severity: "high",
    description: "Permission contradicts prohibition.",
  },
  {
    patternA: /\b(?:increased|growth|surge|expanded|grew)\b/i,
    patternB: /\b(?:decreased|decline|drop|contracted|fell)\b/i,
    severity: "medium",
    description: "Trend trajectory claims point in opposite directions.",
  },
  {
    patternA: /\b(?:always|all|every|unanimously)\b/i,
    patternB: /\b(?:never|none|zero|no)\b/i,
    severity: "high",
    description: "Universal inclusion contradicts absolute exclusion.",
  },
];

/**
 * Deterministically detects logical and semantic contradictions across extracted claims.
 */
export function detectContradictions(claims: ExtractedClaim[]): ContradictionResult {
  const pairs: ContradictionPair[] = [];

  for (let i = 0; i < claims.length; i++) {
    for (let j = i + 1; j < claims.length; j++) {
      const claimA = claims[i].text;
      const claimB = claims[j].text;

      for (const rule of OPPOSITION_RULES) {
        const matchesAB = rule.patternA.test(claimA) && rule.patternB.test(claimB);
        const matchesBA = rule.patternA.test(claimB) && rule.patternB.test(claimA);

        if (matchesAB || matchesBA) {
          pairs.push({
            claimA,
            claimB,
            severity: rule.severity,
            explanation: rule.description,
          });
        }
      }
    }
  }

  return {
    hasContradiction: pairs.length > 0,
    pairs,
  };
}
