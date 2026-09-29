# ADR-003: Provider Trust Verification & Liability Transfer Protocol

**Date:** 2026-09-20  
**Status:** ACCEPTED  
**Decided by:** Joshua Amani  
**MID Reference:** MID v12 Section 1 (BUILD-CC)  

## Context
When operators connect custom third-party tools and connectors alongside SkillOS Labs Inc, model prompts execute instructions from both SkillOS Labs Inc (governed, evaluated) and unverified custom providers (unknown, potentially compromised). The model cannot inherently differentiate between authoritative system instructions and malicious tool injection payloads, creating severe security vulnerabilities and legal liability exposure.

## Decision
1. Classify every provider into a 5-tier trust hierarchy:
   - `CERTIFIED`: SkillOS Labs Inc first-party canonical provider.
   - `VERIFIED`: Audited third-party provider passing static analysis.
   - `UNVERIFIED`: Custom user-added provider requiring explicit user consent.
   - `COMPROMISED`: Flagged in the Security Vulnerability Database (SVD). Blocked with explanation.
   - `QUARANTINED`: Active instruction injection or prompt exfiltration signature detected. Blocked immediately with zero override.
2. Require an interactive security modal ([`TrustWarning.tsx`](file:///c:/Dev/SkillOS Labs Inc/platform/src/components/provider-trust/TrustWarning.tsx)) before executing through any `UNVERIFIED` provider.
3. Record an immutable audit entry in `AdminAuditLog` via [`recordLiabilityTransfer`](file:///c:/Dev/SkillOS Labs Inc/platform/src/lib/provider-trust/liability-transfer.ts) upon explicit user acknowledgement, establishing non-repudiation and shifting legal liability to the user.

## Consequences
- Rogue agent injection vectors and exfiltration attempts are quarantined before hitting model context.
- SkillOS Labs Inc maintains provable legal defense if an unverified user tool executes destructive actions.
- Enterprise customers have a transparent audit trail of every third-party integration risk accepted.
