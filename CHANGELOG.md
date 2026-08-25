# SkillOS Changelog
## Permanent record of all implemented changes across versions.
## This file IS committed to the repository.
## SkillUpdates.md (gitignored) is the scratch space; this is the truth.

Format: newest entries at the top.

---

## [Unreleased] — 2026-08-24

### Added — Provisional Design DNA review drafts
- `drafts/provisional-design-dna/` contains five generated Tier-3 candidate skills, a generated Prompt Quality Evaluator candidate, an explicit review boundary, and a reproducible structural audit.
- These files are not part of `registry/`, are not routable or published, and remain blocked pending human design-system, accessibility, AI-quality, and eventual IP-owner review.

### Blocked — Tiered license migration
- `platform/` is intended to move to BSL 1.1, but no BSL declaration has been implemented.
- The migration is blocked pending incorporation and a documented IP assignment to SkillOS Inc.
- Do not assign a BSL copyright owner or licensor, Change Date, Additional Use Grant, or Change License until SkillOS Inc. owns the IP and supplies the exact declaration.
- The repository's existing MIT licensing remains in effect until the approved migration is completed.

---

## [v2.2.0] — 2026-08-08

### Added — Registry: 24-skill milestone (Tier 0 AI Safety, Tier 1 Agentic + Industry)
- `registry/tier-0/hallucination-guard-v1.0.0.md` — Foundational AI safety skill. Confidence Signal Protocol (CSP) with 5 labels (FACT/INFERENCE/UNCERTAIN/OUTSIDE_TRAINING/VERIFY_REQUIRED). 15 hallucination failure modes across Medical, Legal, Finance, Tech, Academic. Industry-specific traps. 3 output templates. First Tier 0 AI Safety skill in registry.
- `registry/tier-1/agentic-workflow-specialist-v1.0.0.md` — All agentic reasoning loop architectures (ReAct, Plan-and-Execute, ToT, LATS, Reflection, Self-consistency). Multi-agent orchestration patterns, tool design principles, memory systems taxonomy (in-context/episodic/semantic/procedural), mandatory HITL checkpoints. SkillOS-native: documents chain_skills/create_workflow/get_skill_routing. 15 failure modes (loop without termination, prompt injection via tool output, reward hacking, cost explosion). Global-aware: GDPR/NDPR/PDPA data residency for agentic tool calls.
- `registry/tier-1/industry-knowledge-anchor-v1.0.0.md` — Cross-industry grounding for 12 verticals (Healthcare, Legal, Finance, Agriculture, Education, Manufacturing, Logistics, Real Estate, Government, Media, Retail, Energy). Each vertical: when/why/what/how, AI hallucination traps, global regulatory landscape (Kenya DPA 2019, NDPR, NAFDAC, CBK, NHIF/SHIF, FATF, EBA, MHRA, SEBI), confidence rules. 15 failure modes (jurisdiction universalization, Western-centric defaults, informal economy ignorance). Africa-first: M-Pesa, smallholder farming, off-grid energy, last-mile logistics.

### Added — Platform: Phase 4.1 completion
- `platform/src/app/contribute/page.tsx` — Full 13-component SDS checklist, tier selection guide (0-4), 5-step submission workflow, quality bar, GitHub CTA. No mocks.
- `platform/src/app/dashboard/subscription/page.tsx` — Real plan display from Prisma (Subscription relation), animated usage progress bars, upgrade plan cards, Enterprise contact path. Real data from RateLimitUsage.skillBreakdown JSON.
- `platform/src/app/api/studio/extract/route.ts` — Dual-path LLM extraction: OpenAI GPT-4o (if OPENAI_API_KEY) → Anthropic Claude (if ANTHROPIC_API_KEY) → structured template extractor fallback. All paths return same JSON shape. Persists SkillRecording to DB.
- `platform/src/components/Nav.tsx` — Added Contribute link to primary navigation.

### Changed — MCP Runtime v4.1.0
- `runtime/src/index.ts` — Added routing signals for 3 new skills in `create_workflow` and `get_skill_routing` DOMAIN_SIGNALS table: hallucination_guard (fact-check/verify/grounding keywords), agentic_workflow_specialist (agent/orchestrat/hitl keywords), industry_knowledge_anchor (healthcare/legal/finance/regulation keywords). Runtime now covers 21 skills in routing table.

### Infrastructure
- Platform TS: ✅ 0 errors
- Runtime TS: ✅ 0 errors  
- DB seed: ✅ 21 skills upserted

---

## [v2.1.0] — 2026-08-08


### Added — Registry: 19-skill milestone (Phase 2.1 complete)
- `registry/tier-2/nextjs-expert-v1.0.0.md` — App Router, RSC, 4-layer caching model, Edge Runtime, Server Actions. 15 failure modes incl. hydration mismatch, CSRF, env leaks, stale route cache
- `registry/tier-2/nodejs-expert-v1.0.0.md` — Event loop (6 phases), streams + backpressure, Worker Threads, Cluster. 15 failure modes incl. event loop blocking, prototype pollution, SSRF
- `registry/tier-2/python-specialist-v1.0.0.md` — GIL, asyncio, FastAPI, uv+ruff toolchain. 15 failure modes incl. mutable defaults, blocking async, subprocess injection
- `registry/tier-3/auth-patterns-v1.0.0.md` — OAuth2/OIDC/SAML/WebAuthn, JWT RS256, RBAC/ABAC/ReBAC, MFA. Global-aware: SMS OTP rural Kenya test case
- `registry/tier-3/testing-patterns-v1.0.0.md` — TDD, test doubles, Playwright/pytest, Pact contract testing, Stryker mutation testing
- `registry/tier-3/cicd-patterns-v1.0.0.md` — GitHub Actions, blue-green/canary/rolling/feature flags, OIDC secrets. Global-aware: multi-region data residency test

### Added — Platform: Phase 4 feature completion (no mocks)
- `platform/src/app/skills/[skillName]/page.tsx` — Skill detail page: real markdown parsing, SDS 13/13 compliance display, quick-activate command
- `platform/src/app/connectors/page.tsx` — Real DB data, auto-seeds 18 connectors on first visit, Africa-first callout
- `platform/src/app/api/keys/route.ts` — POST creates SHA-256-hashed API key (sk-os_ prefix), plan quota enforcement
- `platform/src/app/api/keys/revoke/route.ts` — Soft-delete revoke, supports JSON + FormData
- `platform/src/app/dashboard/api-keys/page.tsx` — Replaced mocks with real prisma.apiKey queries
- `platform/src/components/Providers.tsx` — Client wrapper fixing SessionProvider-in-Server-Component error
- `platform/prisma/seed.ts` — Reads all registry .md with gray-matter, upserts Skills + RateLimitPolicies
- `platform/src/lib/skill-reader.ts` — Upgraded to gray-matter, 30s/5min cache, searchSkills()
- `platform/src/styles/globals.css` — Added: .code-block, .reveal, badge tier colours, .btn--ghost, .card--interactive

---

## [v2.0.0-beta] — 2026-07-19


### Added — Phase 2.3 Announcement Content (SkillOsUpdates/, gitignored)
- `SkillOsUpdates/LAUNCH-POST.md` — full launch article for dev.to / Hashnode (ready to publish)
- `SkillOsUpdates/LAUNCH-THREAD-X.md` — 12-tweet X/Twitter launch thread (ready to post)
- `SkillOsUpdates/LAUNCH-HN-POST.md` — Show HN post with title, body, and submission timing guidance

### Added — Phase 2.1 New Skills (11-skill milestone — complete Tier 0 + Tier 1)
- `registry/tier-1/mobile-specialist-v1.0.0.md` — compiled via Skill Creator v1.1. Cross-platform (Flutter/React Native) and native iOS/Android. 15 failure modes: insecure token storage, missing certificate pinning, online-only design, low-end device blindness, deep link hijacking, M-Pesa/non-card payment rail assumption. 4 output templates: architecture spec, payment integration, performance debug, store submission checklist.

### Added — Phase 2.1 New Skills (10-skill threshold reached)
- `registry/tier-0/systems-thinking-v1.0.0.md` — compiled via Skill Creator v1.1. Conway's Law, Team Topologies, systemic failure modes (distributed monolith, resume-driven development, Goodhart's Law), 15 domain-specific failure modes, 4 output templates (trade-off analysis, socio-technical map, system dynamics map, root cause analysis).
- `registry/tier-1/ml-ai-specialist-v1.0.0.md` — compiled via Skill Creator v1.1. RAG architectures (chunking, hybrid retrieval, re-ranking), agent topologies, LLMOps evaluation pipelines, 10 domain-specific failure modes (blind top-K, prompt drift, indirect prompt injection, ACL bypass in vector DBs).
- `registry/tier-2/typescript-specialist-v1.0.0.md` — compiled via Skill Creator v1.1. Advanced type theory (discriminated unions, conditional/mapped types), Zod runtime boundary validation, compiler configuration, 10 domain-specific failure modes (the `any` virus, type gymnastics, lying to the compiler with `as Type`).

### Added — Phase 2.2 Community Infrastructure
- `.github/PULL_REQUEST_TEMPLATE.md` — strict SDS enforcement on all contributions: all 13 components, validation model specified, three test results, global defaults checklist, MIT license confirmation
- `.github/ISSUE_TEMPLATE/bug_report.yml` — structured bug reporting with severity classification, model used, reproduction steps, expected vs actual output
- `.github/ISSUE_TEMPLATE/new_skill_proposal.yml` — proposal gate with overlap check, 5 failure mode preview, routing relationships, ethical constraints required before building
- `.github/ISSUE_TEMPLATE/skill_improvement.yml` — SDS component-targeted improvements with regional context field
- `.github/ISSUE_TEMPLATE/config.yml` — disables blank issues, routes general questions to Discussions
- `docs/WORKFLOW-EXAMPLES.md` — three complete multi-skill workflows: Full Stack SaaS (construction fintech context), Financial API (Nigeria CBN + NDPR compliance), Legacy Security Audit
- `docs/INDUSTRY-VERTICALS.md` — 10 industry verticals mapped to base skills + domain-specific skill needs + premium tier opportunities; priority order for next 15 skills

---

## [v1.1.0] — 2026-07-15

### Added
- `docs/ASSUMPTION-TEMPLATE.md` — standardized assumption documentation template
  for all skills when handling 50-79% complete requests. Converts CONDITIONAL
  validation results to PASS by enforcing explicit assumption surfacing.
- `docs/CROSS-TIER-ROUTING-MAP.md` — explicit routing paths between all skills
  across tiers. Defines typed handoff fields for Tier 0→1, Tier 1→2,
  Tier 1↔1, and Tier 1→0 escalation. Foundation for v3.0 Skill Runtime routing.
- `docs/WORKFLOW-EXAMPLES.md` — three complete multi-skill workflow examples
  (SaaS product build, API design, security review).
- `SkillOsTests.md` — structured test scratch file (gitignored).
- `SkillUpdates.md` — update tracking scratch file (gitignored after implementing).
- `CHANGELOG.md` — this file. Permanent version history.
- `MASTER_CONTEXT.md` — complete project context for cross-session continuity.
- `IMPLEMENTATION_ROADMAP.md` — full six-phase roadmap with checklists.
- `SYSTEM_INSTRUCTIONS.md` — enhanced system prompt for Claude Projects.
- `.gitignore` — ignores test and update scratch files.

### Changed
- `README.md` — updated to full eight-layer architecture vision. Added complete
  2026 tool landscape (four categories). Updated roadmap to show v1.0 complete
  and v1.1 active. Added Project Rules, AaaS, IDE Integration to platform description.
- `SKILL-CREATOR.md` — updated to v1.1. Installation now covers all platforms
  (Claude, ChatGPT, Gemini, Codex CLI, OpenCode, Aider, Antigravity, Devin Desktop,
  Nimbalyst). Model table updated to July 2026 frontier.
- `SKILL-DEFINITION-STANDARD.md` — updated to v1.1. Added portability annotations,
  cultural intelligence as named component, full 10-phase Decision Engine,
  Observability added to Constraint Matrix, Skill Temperature Spectrum formalized.
- `CONTRIBUTING.md` — expanded tool guidance (5 terminal agents with example commands).
- `context.md` — updated current status, tool recommendations, validation table.
- `validation/test-harness.md` — added cross-model validation methodology table.
  Clarified that Haiku validation = graceful degradation, not production readiness.
- `registry/tier-0/software-architect-v1.0.1.md` — observability fix applied.
  New Constraint Matrix row, Quality Gate, Mode 1 section, Mode 2 section, FM-18.
  SDS compliance: 12/13 → 13/13.

### Pending (v1.1 in progress)
- Testing strategy formalization for Tier 0 and Tier 1 skills
- Tier 1 cross-model validation on all 3 pilot skills

---

## [v1.0.1] — 2026-07-12 (patch)

### Changed
- `registry/tier-0/software-architect-v1.0.1.md` — observability gap fixed.
  Addresses the one genuine SDS compliance gap found in Phase 2 validation.

---

## [v1.0.0] — 2026-07-12

### Added
- `SKILL-DEFINITION-STANDARD.md` — 13-component SDS governance contract
- `SKILL-CREATOR.md` — 10-phase compiler system prompt
- `registry/tier-0/software-architect-v1.0.0.md` — Tier 0 pilot skill
- `registry/tier-1/frontend-specialist-v1.0.0.md` — Tier 1 pilot skill (3/3 PASS)
- `registry/tier-2/react-expert-v1.0.0.md` — Tier 2 pilot skill
- `README.md` — project front door
- `CONTRIBUTING.md` — contribution guidelines
- `context.md` — AI coding tool session context
- `validation/test-harness.md` — three-test validation standard
- `LICENSE` — MIT
- GitHub Actions SDS compliance validator

### Validation results (v1.0)
- 7/9 PASS · 2/9 CONDITIONAL · 0/9 FAIL
- SDS Compliance: 92% (12/13 — observability gap)
- Model: claude-haiku-4.5 (graceful degradation test)

---

*CHANGELOG.md · SkillOS · MIT License*
