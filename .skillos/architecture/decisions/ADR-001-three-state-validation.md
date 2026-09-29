# ADR-001: Three-State Validation (PASS / FAIL / INCONCLUSIVE)

**Date:** 2026-09-20  
**Status:** ACCEPTED  
**Decided by:** Joshua Amani  
**MID Reference:** MID v12 Section 2  

## Context
Traditional automated testing frameworks force a binary pass/fail verdict. For AI capability specifications (such as SDS v1.1 skills), deterministic checks can prove structural compliance, but semantic evaluation against non-deterministic model backends frequently yields indeterminate or low-confidence evidence. Forcing binary outcomes incentivizes assistants and evaluators to manufacture a "PASS" verdict when evidence is incomplete, or falsely report "FAIL" when a provider was merely unresponsive.

## Decision
All SkillOS Labs Inc validation engines produce one of three explicit states:
- `PASS`: Every deterministic gate and semantic benchmark passed with verifiable evidence $\ge$ threshold.
- `FAIL`: Clear counter-evidence, prompt injection signature, or non-compliance detected.
- `INCONCLUSIVE`: Insufficient evidence or ungrounded model response.

**Inconclusive states never escalate to PASS without fresh empirical evidence.**

## Consequences
- Skill authors and platform administrators receive honest status even during partial outages.
- Zero manufactured scores, simulated verdicts, or ungrounded passes (Constitutional Rule & RULE 8 compliance).
- Skills with ambiguous evaluations remain in review or require manual peer inspection, preserving ecosystem integrity.
