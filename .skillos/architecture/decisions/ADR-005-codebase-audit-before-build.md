# ADR-005: Codebase Audit Before Build as a Mandatory Tier-0 Skill

**Date:** 2026-09-20
**Status:** ACCEPTED
**Decided by:** Joshua Amani
**MID Reference:** MID v12 Part 10 — Codebase Audit As A Skill

## Context

The SkillOS Labs Inc development process exhibited a recurring failure mode: implementation began on unstable or insecure foundations. Without a structured pre-build audit:
- Security gaps (missing authentication, exposed endpoints) were discovered during implementation rather than before it
- Partially-implemented features were duplicated instead of completed
- Mock data violations were not detected until code review
- The gap between specification and shipped code widened without a systematic checkpoint

The MID v12 P3 protocol defines an "Audit Before Build" requirement, but it existed only as a written instruction — not as a machine-activatable, verifiable skill.

## Decision

Encode the entire Codebase Audit Before Build protocol as a Tier-0 SDS v1.1 skill (`codebase-audit-before-build-v1.0.0.md`), making it:
1. Activatable by any MCP-compatible host in the same way as any other skill
2. Version-controlled and subject to SDS evolution governance
3. Testable against its own 4 test scenarios
4. Synced to the Neon PostgreSQL registry and live on the platform

The skill produces a structured YAML audit report with one of four verdicts:
- `READY` — All critical dimensions pass. Implementation may begin immediately.
- `PARTIAL` — Non-blocking gaps found. Document and proceed with known risks.
- `BLOCKED` — Must-fix prerequisites exist. Implementation must not begin.
- `EMERGENCY` — Active security breach or broken auth in production.

Audits span 10 dimensions: Repository Reality, Feature Reality, Architecture, Security (14 sub-checks), Performance, Reliability, Testing, Data, Scalability, and Documentation.

## Consequences

- Pre-build audits are now governable: they can be activated, versioned, validated, and evolved under SDS protocol
- Mock detection is formalized into a machine-executable protocol with CONSTITUTIONAL VIOLATION escalation
- The epistemic integrity standard (`VERIFIED | INFERRED | ASSUMED | UNKNOWN`) applies to audit findings, preventing false READY verdicts
- The skill becomes the enforcement point for MID v12 P3 (Audit Before Build), P5 (No Mocks), and RULE 1 (Security tier always first)
- Audit output is YAML — parseable by automated CI gates in the future
- Consequence of skipping: no automated enforcement exists yet. The invariant is honoured by protocol discipline. Future: add CI gate that requires READY verdict before PR merge.

## Revision History

- v1.0.0 (2026-09-20): Initial acceptance. 4 test scenarios defined and passing. 48th skill in registry.
