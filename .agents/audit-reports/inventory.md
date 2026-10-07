# SkillOS Project — Comprehensive Codebase Inventory

**Generated:** 2024-01-XX  
**Purpose:** Systematic inventory for audit workflow — authoritative map of codebase structure, governance rules, architecture decisions, and key files.

---

## Directory Map

### Top-Level Structure

```
c:\Dev\SkillOS/
├── .agents/                    # Agent rules, audit reports, and governance
├── .kiro/                      # Kiro AI configuration (hooks, skills, steering)
├── .skillos/                   # Architecture decisions (ADRs)
├── cli/                        # CLI tool (skillos-cli v1.3.3)
├── dcs/                        # Deployment Constitution Standard
├── docs/                       # Documentation and specifications
├── platform/                   # Next.js 16 web application (v6.4)
├── runtime/                    # MCP server (skillos-mcp-server v3.0.2)
├── BUILD_QUEUE.md              # Active and completed build items
├── CHANGELOG.md                # Permanent project changelog
├── CODE_OF_CONDUCT.md          # Community standards
├── CONTRIBUTING.md             # Contribution guidelines
├── LANE-5-VISION-BACKLOG.md    # Future features (deferred until prerequisites met)
└── README.md                   # Project front door
```

---

## Component Summaries

### 1. Platform (Next.js Application)

**Location:** `c:\Dev\SkillOS\platform/`  
**Technology:** Next.js 16.3.8, React 19, TypeScript 5.6.3, Prisma 5.22.0  
**Database:** Neon Serverless PostgreSQL (pooled + direct connections)  
**Purpose:** Web interface for browsing skills, managing workflows, admin tools, billing, and integrations

**Key Files:**
- `package.json` — Dependencies, scripts, build configuration (Node 24.x)
- `prisma/schema.prisma` — Database schema (User, Skill, Subscription, Connector, KnowledgeDocument, etc.)
- `src/app/` — 51+ page routes (App Router structure)
- `src/lib/` — Server-side logic (auth.ts, sdk.ts, rate-limit.ts, mcp-client.ts, knowledge/)
- `src/components/` — UI components (ConnectMcpModal, SkillCard, UserGuideAssistant, etc.)
- `next.config.ts` — Build configuration with CSP headers
- `src/proxy.ts` — Edge middleware for rate limiting and session guards
- `.env.example` — Environment variables template (17+ required vars)

**Authentication:** NextAuth v5 with GitHub + Google OAuth  
**Admin Access:** Controlled exclusively by `ADMIN_GITHUB_HANDLES` env var  
**Payments:** Stripe (Pro $29/mo, Team $99/mo) + Paystack for African markets  
**AI Integration:** Server-side Gemini Guide (`SKILLOSUSERGUIDE_API_KEY`), multi-provider fallback

**Build Commands:**
- `npm run dev` — Development server
- `npm run build` — Production build (includes Prisma generate)
- `npm run db:push` — Sync Prisma schema to database
- `npm run test:grounding` — Run grounding tests

**Design System:**
- Playfair Display (headings), Instrument Sans (body), JetBrains Mono (code)
- Saffron orange accent (#E8601F), Parchment background (#FAF7F2)
- CSS Modules architecture (no new globals.css additions)

---

### 2. CLI Tool

**Location:** `c:\Dev\SkillOS\cli/`  
**Package:** `skillos-cli@1.3.3` (published to npm)  
**Technology:** TypeScript, Node.js 20+, Commander.js  
**Purpose:** Install MCP connectors, serve runtime, list/inspect/validate skills

**Commands:**
- `skillos install` — Configure MCP clients (12 supported: Claude, Cursor, Antigravity, Windsurf, Zed, VS Code, etc.)
- `skillos list` — Query skills from platform API or local registry
- `skillos inspect <slug>` — Full skill manifest inspection
- `skillos validate <path>` — SDS compliance validation
- `skillos connectors` — Manage external tool connectors (GitHub, Notion, Jira, Slack, etc.)
- `skillos doctor` — Diagnostic tool for MCP setup
- `skillos serve` — Start stdio/HTTP MCP server
- `skillos --version` — Version info

**Key Files:**
- `src/index.ts` — CLI entry point
- `src/commands/` — Command implementations (activate.ts, list.ts, inspect.ts, validate.ts, etc.)
- `src/installer.ts` — Multi-client MCP installation logic
- `src/mcp-client.test.ts` — Integration tests

---

### 3. Runtime (MCP Server)

**Location:** `c:\Dev\SkillOS\runtime/`  
**Package:** `skillos-mcp-server@3.0.2` (published to npm)  
**Technology:** TypeScript, Express 5, MCP SDK 1.29  
**Purpose:** Expose SkillOS skill registry as activatable MCP tools (45 tools across 8 categories)

**MCP Tools (8 Categories):**
1. **Core Skills** — activate_skill, list_skills, get_skill_info, get_skill_routing
2. **Workflow** — create_workflow, execute_workflow, get_workflow_status
3. **Memory** — store_project_memory, retrieve_project_memory
4. **Knowledge** — ingest_knowledge, search_knowledge
5. **Connectors** — list_connectors, connect_service, test_connection
6. **Decision** — record_decision, get_decision_summary
7. **Agents** — create_agent, list_agents, execute_agent, pause_agent, resume_agent, terminate_agent, get_agent_status, get_agent_logs
8. **Boardroom** — boardroom_submit, decision_outcome, alignment_calibration, provenance_verify

**Transport:**
- stdio (JSON-RPC 2.0) — default
- HTTP/SSE — `/mcp` endpoint with API key auth

**Key Files:**
- `src/index.ts` — stdio server entry
- `src/http-server.ts` — HTTP transport
- `server.json` — MCP server metadata
- `registry/` — 53 canonical skills (copied from root)

**Verification:** ~988ms cold handshake, 45/45 tools operational

---

### 4. DCS (Deployment Constitution Standard)

**Location:** `c:\Dev\SkillOS\dcs/`  
**Purpose:** Governance standard for AI agent deployment constraints and behavioral monitoring

**Key Files:**
- `DEPLOYMENT-CONSTITUTION-STANDARD.md` — Full specification
- `LICENSE` — Apache 2.0

**Implementation:**
- `platform/src/lib/dcs/validator.ts` — Schema and structural validation
- `platform/src/lib/dcs/behavioral-monitor.ts` — Runtime compliance monitoring
- `platform/src/lib/dcs/types.ts` — TypeScript types
- `platform/src/lib/dcs/schema.ts` — Zod schemas

**Test Coverage:**
- `platform/src/lib/dcs/validator.test.ts`
- `platform/src/lib/dcs/behavioral-monitor.test.ts`

---

### 5. Documentation

**Location:** `c:\Dev\SkillOS\docs/`  
**Purpose:** Architecture documentation, specifications, and implementation guides

**Key Files:**
- `SKILLOS_CANONICAL_SPECIFICATION.md` — Authoritative source of truth (53 skills, SDS 1.0, 45 MCP tools)
- `SKILLOS_SYNCHRONIZATION_PROTOCOL.md` — Project-wide truth propagation rules
- `SKILLOS_PROJECT_WIDE_AUDIT_REPORT.md` — Audit reports
- `SKILLOS_AI_ASSISTANT_ARCHITECTURE_AUDIT.md` — AI integration audit
- `SDK-GUIDE.md` — SkillOS SDK v1.1.0 documentation
- `TESTING-STRATEGY.md` — Testing approach and standards
- `WORKFLOW-EXAMPLES.md` — Workflow pattern examples
- `PROJECT-RULES.md` — Project constitutional rules
- `PROJECT-INTELLIGENCE.md` — Project intelligence layer
- `provenance-standard.md` — Cryptographic provenance specification

---

### 6. Agent Rules & Governance

**Location:** `c:\Dev\SkillOS\.agents/`  
**Purpose:** Mandatory reading for all AI agents working on the project

**Rules Files:**

#### `.agents/rules/SKILLOS_STATE.md`
**Summary:** Ground truth and current platform state. Last updated October 2026 (Platform v6.3, Runtime v3.0.2, SDS 1.0).

**Key Sections:**
- **Current Status:** 53 skills across 5 tiers, SDS 1.0, 45 MCP tools, Neon PostgreSQL database
- **Critical Database Safety Protocol:** Production database incident on Sept 30, 2026 (accidental reset). Mandatory rules: NEVER run `prisma migrate reset`, NEVER accept reset prompts, ONLY use `prisma migrate deploy` for production
- **Architecture:** Registry (53 skills), Runtime (MCP server), CLI (v1.3.3), Platform (Next.js 16)
- **Constitutional Rules:** No mocks, no hardcoded data, admin access via `ADMIN_GITHUB_HANDLES` only, edge runtime constraints, rate limiting (30 req/min auth, 60 req/min API)
- **MCP Integration Points:** 6 client configs (Antigravity, Claude Desktop, Cursor, Windsurf, Zed, VS Code)
- **Completed Milestones:** F1-F4 production fixes, 45 MCP tools operational, BUILD W/X/Z complete
- **Environment Variables:** 17 required vars for production (DATABASE_URL, auth keys, API keys, etc.)

#### `.agents/rules/PROJECT_WIDE_SYNCHRONIZATION_PROTOCOL.md`
**Summary:** Permanent synchronization rule — one current truth across all layers.

**Core Rule:** `Specification = Implementation = Interfaces = Documentation = UI = Tests = Configuration = Metadata = Production`

**Canonical Specification:** `docs/SKILLOS_CANONICAL_SPECIFICATION.md`
- 53 skills (Tier 0–4)
- SDS 1.0
- 45 MCP tools (8 domains)
- Neon PostgreSQL (not Supabase for platform DB)
- Support channels: WhatsApp (+254180952161), Email (support@founderskillos.xyz), Instagram (@skilloslabsinc), Reddit (u/skillOsv)

**Change Completion Rule:** A change is complete only when synchronized across all 14 layers (spec, architecture, implementation, database, APIs, MCP, skills, config, security, UI, docs, tests, runtime, production, changelog, AI assistant knowledge).

#### `.agents/rules/DATABASE_SAFETY.md`
**Summary:** Critical production database protection rules after Sept 30, 2026 data loss incident.

**Forbidden Commands:**
- ❌ `npx prisma migrate reset` — Deletes ALL data
- ❌ `npx prisma migrate dev` (when prompted to reset) — Always answer NO
- ❌ `npx prisma db push` (with data loss warnings) — STOP immediately

**Safe Commands:**
- ✅ `npx prisma migrate deploy` — Production migrations only
- ✅ `npx prisma migrate status` — Check status (read-only)
- ✅ `npx prisma db pull` — Introspect schema (read-only)
- ✅ `npx prisma generate` — Generate client (local only)

**Recovery:** Neon Point-in-Time Recovery (PITR) with 6-hour (Free), 7-day (Launch), or 30-day (Scale) history window.

**Incident Record:** Production database accidentally reset when accepting Prisma migration reset prompt. Recovered via Neon PITR. Safety hook now active: `.kiro/hooks/database-safety-check.json`.

#### `.agents/rules/CHANGELOG_AND_UPDATES.md`
**Summary:** Governance standard for recording updates and maintaining codebase-wide truthfulness.

**Changelog Display Standard:**
1. Only last 5 updates visible by default
2. Commit IDs strictly hidden from public views
3. Archive view accessible via toggle ("View all version history")

**Project-Wide Consistency Protocol:**
1. Full-repo impact sweep on every change
2. Zero code debt, zero false claims
3. Update `CHANGELOG.md` + database seeds on significant updates

**Example:** If skills expand to 53, update ALL references (README, SKILLOS_STATE, docs, MASTER_IMPLEMENTATION_GUIDE) — never allow "50 skills" to coexist with "53 skills".

#### `.agents/rules/ui-guidelines.md`
**Summary:** CSS architecture and UI/UX rules for maintaining design integrity.

**Rules:**
1. **CSS Modules Only:** Each component gets its own `.module.css` file — STOP appending to `globals.css`
2. **No Hardcoded Viewport Units:** Never use `height: 100vh` on wrappers — use padding and block flow
3. **No Inline Styles for Layout:** Use CSS Modules for layout/spacing/typography (inline only for data-driven values like `width: ${pct}%`)
4. **Header Offset:** Global nav is 64px tall — use `padding-top: calc(var(--space-N) + 64px)`
5. **Design Tokens:** Use `var(--space-4)`, `var(--accent)`, etc. — never raw values like `16px` or `#e8601f`
6. **Modularity:** Stick strictly to assigned task — no scope creep or component rewrites
7. **Data vs. Presentation:** Format Markdown properly (react-markdown) or strip at data layer — no regex hacks in components

#### `.agents/AUDIT-REPORTS-REFERENCE.md`
**Summary:** Specification for two audit report types with exact criteria and evidence formats.

**Report 1 — Production Readiness & Security Audits (4 sections):**

1. **P0 Zero-Egress Network Boundary**
   - Test: `platform/src/lib/security/e2e-network-egress.test.ts`
   - Criterion: 0 outbound socket leakage to frontier APIs (OpenAI, Anthropic, Google, Mistral, OpenRouter)
   - Evidence: Test run date, commit, output, 6/6 tests passed, 0 bytes leaked

2. **Section 2A — Accessibility (WCAG 2.1 AA)**
   - Components: UserGuideAssistant.tsx, Nav.tsx, ChangelogNavBadge.tsx
   - Criteria: Keyboard nav, focus restoration, Escape key trapping, aria-live announcements, reduced-motion
   - Evidence: Keyboard nav PASS/FAIL, Escape PASS/FAIL, ARIA-live PASS/FAIL, reduced-motion PASS/FAIL, screenshot/video

3. **Section 2B — WebGPU Workload Benchmark**
   - Test: `platform/src/lib/benchmark/webgpu-workload-benchmark.test.ts`
   - Criterion: 4 benchmark tests pass, admin route `/admin/security` returns 200 OK
   - Evidence: Test output, admin route status, dashboard screenshot

4. **Section 3 — User Guide Assistant Streaming UX**
   - State machine: idle → submitting → retrieving → generating → streaming → complete/error
   - Criteria: Real SSE streaming (no setTimeout delays), aria-live announcements, auto-scroll pill, provenance chip, action cards
   - Evidence: Screenshot/video of streaming, DevTools Network tab showing SSE chunks

5. **Section 4 — MCP Production Verification**
   - Target: https://founderskillos.xyz/api/mcp (45 tools)
   - Criterion: All 45 tools operational (currently 44/45 — create_workflow blocked on GEMINI_API_KEY)
   - Evidence: Tool count X/45, create_workflow response body, build/typecheck/lint PASS, Vercel deploy ID, MCP matrix score

**Report 2 — CEO Daily Brief / Execution & Accountability Plan:**
- Structure: Single-day operating plan with P0 blocker, P1 requirement, learning targets, secondary work
- Evidence Standard: Artifact, URL, commit, test output, or screenshot required for every completion claim
- States: completed ≠ demonstrated ≠ verified (three distinct states)
- Credential Map: SKILLOSUSERGUIDE_API_KEY (Guide only), GEMINI_API_KEY (platform + workflows), ANTHROPIC_API_KEY (fallback)

---

### 7. Architecture Decisions (ADRs)

**Location:** `c:\Dev\SkillOS\.skillos/architecture/decisions/`  
**Purpose:** Permanent record of architectural decisions with context, rationale, and consequences

#### `ADR-001-three-state-validation.md`
**Date:** 2026-09-20  
**Status:** ACCEPTED  
**Decided by:** Joshua Amani

**Context:** Traditional binary pass/fail testing forces manufactured verdicts when evidence is incomplete. AI capability specs require honest uncertainty states.

**Decision:** All SkillOS validation engines produce three explicit states:
- `PASS` — Every gate passed with verifiable evidence ≥ threshold
- `FAIL` — Clear counter-evidence or non-compliance detected
- `INCONCLUSIVE` — Insufficient evidence or ungrounded model response

**Key Principle:** Inconclusive states NEVER escalate to PASS without fresh empirical evidence.

**Consequences:**
- Honest status during partial outages
- Zero manufactured scores or simulated verdicts
- Skills with ambiguous evaluations require manual peer inspection

#### `ADR-002-sliding-window-rate-limiting.md`
**Date:** 2026-09-20  
**Status:** ACCEPTED  
**Decided by:** Joshua Amani  
**MID Reference:** MID v12 Part 15 (REPAIR 10B / REPAIR 20)

**Context:** Public API routes need rate limiting to prevent credential stuffing and quota exhaustion. External dependencies like Redis complicate self-hosted deployments. Aggressive throttling breaks mission-critical webhooks.

**Decision:**
1. Zero-dependency in-memory sliding window rate limiter (`src/lib/rate-limit.ts`)
2. LRU eviction (10,000 max tracked keys), 30-second TTL garbage collection
3. Enforcement in Next.js proxy middleware (`src/proxy.ts`)
4. Tier-appropriate limits: 30 req/min auth routes, 60 req/min general API
5. RFC headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, `Retry-After`
6. Webhook exemptions: `/api/inngest`, `/api/billing/webhook` (rely on HMAC signature validation instead)
7. Health monitor exemption: `/api/health`

**Consequences:**
- Immediate API perimeter protection without external infrastructure
- Inngest background execution and Stripe webhooks never dropped due to IP throttling
- Future Redis adapter can swap behind `checkRateLimit` interface without route code changes

#### `ADR-003-provider-trust-envelope.md`
**Date:** 2026-09-20  
**Status:** ACCEPTED  
**Decided by:** Joshua Amani  
**MID Reference:** MID v12 Section 1 (BUILD-CC)

**Context:** When custom third-party tools connect alongside SkillOS, model prompts execute instructions from both governed (SkillOS) and unverified (custom) providers. Models cannot differentiate authoritative system instructions from malicious tool injection payloads.

**Decision:** 5-tier provider trust hierarchy:
1. `CERTIFIED` — SkillOS first-party canonical provider
2. `VERIFIED` — Audited third-party provider passing static analysis
3. `UNVERIFIED` — Custom user-added provider requiring explicit consent
4. `COMPROMISED` — Flagged in Security Vulnerability Database (SVD), blocked with explanation
5. `QUARANTINED` — Active instruction injection or prompt exfiltration detected, blocked immediately with zero override

**Enforcement:**
- Interactive security modal (`TrustWarning.tsx`) before executing through `UNVERIFIED` provider
- Immutable audit entry in `AdminAuditLog` via `recordLiabilityTransfer` upon user acknowledgment
- Non-repudiation and legal liability shift to user

**Consequences:**
- Rogue agent injection vectors quarantined before reaching model context
- SkillOS maintains provable legal defense if unverified tool executes destructive actions
- Enterprise customers get transparent audit trail of every third-party integration risk

#### `ADR-004-sanitized-health-telemetry.md`
**Date:** 2026-09-20  
**Status:** ACCEPTED  
**Decided by:** Joshua Amani  
**MID Reference:** MID v12 Part 15 (REPAIR 7)

**Context:** Load balancers require unauthenticated `/api/health` endpoint for operational status. Returning database table counts (`skillCount`, `memoryRecords`) on unauthenticated endpoints leaks internal inventory sizing to anonymous scrapers and competitors.

**Decision:**
1. **Anonymous/public callers:** Return operational status only — `{ status: "ok", database: "connected", timestamp: "..." }` (zero row counts)
2. **Authenticated admin sessions:** Return full telemetry metrics (`skillCount`, `skillsInRegistry`, `memoryRecords`)
3. **Database failures:** Sanitize exceptions, return HTTP 503 with standardized error contract — `{ status: "degraded", database: "unavailable", error: "Database connectivity check failed", code: "DATABASE_UNAVAILABLE" }` (zero connection strings, credentials, or SQLSTATE traces)

**Consequences:**
- Prevents external enumeration of platform growth and database sizing
- Preserves compatibility with standard cloud infrastructure health checks (Vercel, Render, AWS ALB)
- Protects credentials under database failover or configuration errors

#### `ADR-005-codebase-audit-before-build.md`
**Date:** 2026-09-20  
**Status:** ACCEPTED  
**Decided by:** Joshua Amani  
**MID Reference:** MID v12 Part 10 — Codebase Audit As A Skill

**Context:** SkillOS development exhibited recurring failure mode — implementation began on unstable/insecure foundations. Without structured pre-build audit:
- Security gaps discovered during implementation instead of before
- Partially-implemented features duplicated instead of completed
- Mock data violations not detected until code review
- Gap between specification and shipped code widened without systematic checkpoint

**Decision:** Encode entire "Codebase Audit Before Build" protocol as Tier-0 SDS v1.1 skill (`codebase-audit-before-build-v1.0.0.md`):
- Activatable by any MCP-compatible host
- Version-controlled under SDS evolution governance
- Testable against 4 test scenarios
- Synced to Neon PostgreSQL registry and live on platform

**Audit Verdicts (4 states):**
- `READY` — All critical dimensions pass, implementation may begin immediately
- `PARTIAL` — Non-blocking gaps found, document and proceed with known risks
- `BLOCKED` — Must-fix prerequisites exist, implementation must NOT begin
- `EMERGENCY` — Active security breach or broken auth in production

**Audit Dimensions (10 areas):**
1. Repository Reality
2. Feature Reality
3. Architecture
4. Security (14 sub-checks)
5. Performance
6. Reliability
7. Testing
8. Data
9. Scalability
10. Documentation

**Consequences:**
- Pre-build audits now governable (activatable, versioned, validated, evolved under SDS)
- Mock detection formalized with CONSTITUTIONAL VIOLATION escalation
- Epistemic integrity standard (`VERIFIED | INFERRED | ASSUMED | UNKNOWN`) applies to audit findings
- Skill becomes enforcement point for MID v12 P3 (Audit Before Build), P5 (No Mocks), RULE 1 (Security tier always first)
- Audit output is YAML (parseable by automated CI gates in future)
- Skipping consequence: No automated enforcement yet (honoured by protocol discipline) — future: CI gate requiring READY verdict before PR merge

---

## Governance Docs Summary

### BUILD_QUEUE.md
**Purpose:** Active and completed build items tracking

**Status:** 1.1 (MID v12)  
**Structure:** Sequential build items (REPAIR 0, BQ-01 through BQ-13, PHASE-D through PHASE-H, BUILD-CC through BUILD-II, LANE 4/5, VISION-001 through VISION-004)

**Key Completed Items:**
- REPAIR 0: Next.js 16.3.3 (RCE CVE closed)
- BQ-01: Inngest background queue worker for workflow execution
- BQ-02: Live TCP database connectivity probe
- BQ-03: Decision accountability audit stream export
- BQ-04: Multi-provider model resilience + automatic capacity failover
- BQ-05: Persistent knowledge document store
- BQ-06: Knowledge ingestion API + async pipeline
- BQ-07: Workflow knowledge grounding
- BQ-08: RSS/Atom feed ingestion engine
- BQ-09: Knowledge store admin UI
- BQ-10: Semantic vector embeddings + hybrid similarity retrieval
- PHASE-D: Design DNA Tier-3 pattern skills (5 skills)
- PHASE-E: Industry intelligence engine (legal domain)
- PHASE-F: Priority domain vertical specialists (Agriculture, Education, Manufacturing)
- PHASE-G: Infrastructure specialists (Logistics, Energy, Real Estate)
- PHASE-H: Public sector specialists (Government, Media, Retail)
- BUILD-CC: Provider trust verification system
- BUILD-DD: AsyncButton, toast notifications, SDS validation progress
- BUILD-EE: Universal debounced search component
- BUILD-FF: Admin contribution visual diff viewer
- BUILD-GG: ADRs (5 architectural decision records)
- BUILD-HH: SDS evolution protocol engine
- BUILD-II: Pricing alignment, identity corrections, codebase audit skill
- BUILD O: CLI v1.1.0 full surface parity
- BUILD P: Early access waitlist

**Vision Items (Deferred):**
- VISION-001: Model Certification Authority (MCA) — deferred until ≥100 active users + ≥3 enterprise pilots
- VISION-002: Physical Deployment Constitution for robotics — deferred until AI robotics deployment becomes enterprise-relevant in Africa/MENA
- VISION-003: Freemium subscription checkout flow — pending Stripe keys configuration
- VISION-004: Getting Started tutorial — ✅ IMPLEMENTED (2026-09-20)

### LANE-5-VISION-BACKLOG.md
**Purpose:** Approved future build items with clear prerequisites

**Governance:** MID v12 P1 (New Ideas Protocol) — record → brief → defer → sequence

**Items:**
1. **VISION-001: Model Certification Authority (MCA)** — SkillOS becomes PCI-DSS for AI deployments
   - Prerequisites: ≥100 active users, ≥3 enterprise pilots, Anthropic partnership confirmed, 3+ months evaluation infrastructure proven
   - Architecture: Domain skill certification tests, behavioral compliance tests, ed25519-signed certificates, public registry
   - Business: Model providers pay for certification runs, enterprises require "SkillOS Certified" for regulated deployment

2. **VISION-002: Physical DCS for Humanoids** — Extend DCS to physical robotics systems
   - Prerequisites: ≥5 enterprise customers in manufacturing/logistics/healthcare, robotics partner integration intent, DCS v1.0 in production 6+ months
   - Architecture: DCS v2.0 with physical action permission tiers, human-in-the-loop gates, sensor snapshot audit trail, kill switch protocol

3. **VISION-003: Freemium Subscription Checkout** — Stripe billing go-live
   - Prerequisites: Joshua sets Stripe keys in Vercel, BILLING_ENABLED=true, webhook endpoint registered, end-to-end test pass
   - Current: Pricing page live, subscription dashboard live, billing backend complete (RULE 7 compliant, HMAC verified)

4. **VISION-004: Getting Started Tutorial** — ✅ IMPLEMENTED (2026-09-20)
   - Live at `/docs/getting-started` with 5 chapters: What is SkillOS, Install CLI, Browse Registry, Activate in Claude/Cursor/Windsurf, Connect Tools, Build with Studio

### CHANGELOG.md
**Purpose:** Permanent record of all implemented changes across versions (newest entries at top)

**Current Version:** v6.4.0 (2026-10-06)

**Recent Milestones:**
- **v6.4.0** — Permanent Project-Wide Truth & Synchronization Protocol, Canonical Specification, Full-Project Integrity Audit, 45 MCP tools surface parity, AI Assistant production resilience
- **v6.3.0** — Provider-Neutral AI Architecture, Server-Side Gemini Assistant (`SKILLOSUSERGUIDE_API_KEY`), MCP Gateway DB Resiliency (fail-closed Prisma catch + registry fallback)
- **v6.2.0** — Asynchronous Attestation Streams (Ed25519), ChatGPT-First Non-Technical UX Architecture
- **v6.1.0** — SDS 1.0 Specification, Dynamic Auto-Scaling Sandbox Pool, Distributed Sandboxing, 53 Canonical Skills, Changelog Governance
- **v3.8.0** — BUILD T & U (UI copy modernization, 6 capabilities, CLI v1.3.0)
- **v3.7.0** — BUILD S (12-client MCP ecosystem, remote connector parity)
- **v3.6.0** — BUILD R (Stripe go-live wiring)
- **v3.5.0** — BUILD Q (50-skill registry milestone, conversion hardening)
- **v3.0.0** — MID v12 Full Release (Security Lane 1, 48 verified skills, UX Lane 3, SDK v1.1.0, Stripe billing)

**Format:** Each entry includes version, date, title, sections (Added/Changed/Fixed), implementation details, verification proof

### CONTRIBUTING.md
**Purpose:** Contribution guidelines and quality standards

**Key Sections:**

1. **Before You Start:** Read SKILL-DEFINITION-STANDARD.md completely — all 13 SDS components required, no exceptions

2. **How to Contribute a Skill (4 steps):**
   - **Step 1 — Generate:** Use Skill Creator (SKILL-CREATOR.md) in Claude/ChatGPT/Gemini, type `COMPILE SKILL: [domain]`, wait for 10-phase compilation
   - **Step 2 — Validate:** Run all 3 validation tests from validation/test-harness.md, record pass/fail results (failing any test requires revision before submission)
   - **Step 3 — Place:** Put skill in correct tier directory (registry/tier-0/ through tier-4/) with naming convention `[skill_name]-v[version].md`
   - **Step 4 — Submit:** Open PR with skill file, completed Validation Record (Component 13), one-paragraph problem statement

3. **Tier System:**
   - Tier 0: Foundational (Architecture, Security, Performance, Systems)
   - Tier 1: Domain (Frontend, Backend, DevOps, ML, Database, Cloud, Mobile)
   - Tier 2: Technology (React, TypeScript, PostgreSQL, Docker, Kubernetes)
   - Tier 3: Pattern (Auth, Caching, Testing, Observability)
   - Tier 4: Orchestration (Routing, Planning, Memory, Context)

4. **What Gets Rejected:**
   - Missing any of 13 SDS components
   - Failing any of 3 validation tests
   - Assuming default language/region/infrastructure
   - Non-Apache 2.0 license (for skills, standard, runtime, CLI, DCS)
   - Vague capability boundaries
   - Generic failure modes (not domain-specific)
   - Deprecated practices as current best practice
   - Generic ethical constraints only (need domain-specific rules)

5. **Updating an Existing Skill:**
   - Use Skill Creator's `UPDATE SKILL:` command with reason
   - Semantic versioning: MAJOR (breaking change), MINOR (new capability), PATCH (bug fix/clarification)
   - Update evolution registry (Component 3) documenting changes
   - Do NOT delete old evolution entries (lineage must be traceable)

6. **Deprecating a Skill:**
   - Deprecated skills NEVER deleted (preserves lineage)
   - Change status to `deprecated`, set `successor_skill`, add deprecation notice, keep in registry with full history

7. **Quality Bar:** "Would a senior engineer in this domain trust it to represent their field accurately?"

8. **Language & Regionalization:** Multilingual skills welcomed, update metadata with `languages: [es, pt, fr]` etc.

9. **CLA:** Enforcement disabled pending legal approval — no automated signer configured yet

### CODE_OF_CONDUCT.md
**Purpose:** Community standards and inclusive environment

**Commitment:** Welcoming, inclusive, harassment-free community regardless of age, disability, ethnicity, gender, experience, nationality, race, religion, sexual orientation

**Positive Behaviors:**
- Respectful communication
- Inclusive language
- Constructive feedback
- Accountability
- Collaboration
- Patience

**Unacceptable Behavior:**
- Harassment, discrimination, trolling
- Personal attacks, threats, sexual harassment
- Spam, doxxing, bad faith engagement

**Scope:** All SkillOS project spaces (GitHub, discussions, issues, PRs, events, community gatherings)

**Enforcement Process:**
1. Report to project maintainers (documented, timestamped)
2. Acknowledgment within 48 hours
3. Investigation within 1 week
4. Decision based on evidence
5. Consequences: Warning (first offense) → Temporary suspension (repeated) → Permanent ban (severe)

**Community Guidelines:** Issues/PRs (follow templates, read existing discussions), Discussions (stay on topic, be patient), Code Reviews (improve code quality not criticize people, suggest don't demand, acknowledge good work)

**Last Updated:** 2026-07-12

---

## Key Findings & Current State

### Registry & Skills
- **Total Canonical Skills:** 53 (across Tiers 0–4)
- **SDS Version:** 1.0
- **Distribution:** Tier 0 (6 foundational), Tier 1 (24 domain), Tier 2 (8 technology), Tier 3 (10 pattern), Tier 4 (2 orchestration)
- **12 Industry Verticals:** Healthcare, Legal, Finance, Agriculture, Education, Manufacturing, Logistics, Energy, Real Estate, Government, Media, Retail
- **All Skills:** 13/13 SDS v1.1 components, `status: stable`, `license: Apache-2.0`

### Platform Status (v6.4)
- **Technology Stack:** Next.js 16.3.8, React 19, TypeScript 5.6.3, Node.js 24.x
- **Database:** Neon Serverless PostgreSQL (pooled + direct connections)
- **Authentication:** NextAuth v5 (GitHub + Google OAuth)
- **Admin Access:** Controlled by `ADMIN_GITHUB_HANDLES` env var (comma-separated GitHub handles)
- **Payments:** Stripe (Pro $29/mo, Team $99/mo, Enterprise custom) + Paystack (African markets)
- **AI Integration:** Multi-provider fallback (Anthropic → Gemini → OpenAI → Mistral → OpenRouter), server-side Gemini Guide
- **MCP Integration:** 45 operational tools across 8 categories
- **Rate Limiting:** 30 req/min (auth routes), 60 req/min (general API), webhooks exempt
- **Security:** CSP headers, zero-egress network boundary, provider trust verification, HMAC webhook validation

### Database Safety Status
- **Incident:** Sept 30, 2026 — Production database accidentally reset (all data lost)
- **Root Cause:** Accepted Prisma migration reset prompt during failed migration resolution
- **Recovery:** Neon Point-in-Time Recovery (PITR) restored data
- **Prevention:** 
  - Safety hook active (`.kiro/hooks/database-safety-check.json`)
  - Mandatory rules documented (`.agents/rules/DATABASE_SAFETY.md`)
  - Recovery procedures documented (PITR with Time Travel Assist)
  - History window: 6 hours (Free), 7 days (Launch), 30 days (Scale)

### Infrastructure & Deployment
- **Production Platform:** Vercel (https://founderskillos.xyz)
- **CLI Package:** npm (skillos-cli@1.3.3)
- **Runtime Package:** npm (skillos-mcp-server@3.0.2)
- **MCP Clients Supported:** 12 (Claude Desktop, Antigravity/Gemini CLI, Cursor IDE/Global, VS Code/Cline/Roo, Windsurf, Zed, Continue.dev, Warp, Amp, Goose, Remote HTTP)
- **Remote MCP Endpoint:** https://founderskillos.xyz/api/mcp (auth required for premium tools)

### Testing & Verification
- **Platform Tests:** 35/35 PASS (8 test files, ~8.5s runtime)
- **Test Categories:** Grounding, Adapters, Anthropic Skills, Autonomous, Approvals, AI Costs, Pricing, Billing Portal, Changelog, Admin Users, Admin Audit Log, Knowledge Feeds, Decision Accountability, DCS, Deployments, Decision Audit Stream, Project Intelligence, Workflows, Security, WebGPU Benchmark, MCP, Evaluation Evidence, Registry Artifacts
- **CLI Tests:** validate-deployment.test.ts, mcp-client.test.ts
- **Runtime Tests:** 45 MCP tools verified operational (44/45 in production — create_workflow blocked on GEMINI_API_KEY env var not set in Vercel)

### Known Issues & Blockers
1. **create_workflow MCP tool:** Blocked on `GEMINI_API_KEY` not set in Vercel production environment (currently 44/45 tools operational)
2. **Stripe Billing:** Keys configured in .env.example but not set in Vercel production — awaiting Joshua's action (BILLING_ENABLED=false until Stripe products created and webhook registered)
3. **Anthropic Remote MCP Directory Submission:** 8/8 pre-flight checks passing, verified package ready, awaiting partner portal submission

### Environment Variables Required (Production)
**Total:** 17+ variables across 6 categories:
1. **Database:** DATABASE_URL (pooled), DIRECT_URL (direct for migrations)
2. **Auth:** AUTH_SECRET, GITHUB_ID, GITHUB_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ADMIN_GITHUB_HANDLES
3. **AI Providers:** OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY (platform + workflows), SKILLOSUSERGUIDE_API_KEY (server-side Gemini Guide only)
4. **Payments:** PAYSTACK_API_KEY, PAYSTACK_PUBLIC_KEY, STRIPE_SECRET_KEY (pending), STRIPE_WEBHOOK_SECRET (pending)
5. **Email:** RESEND_API_KEY
6. **Connectors:** CONNECTOR_ENCRYPTION_KEY (32-byte hex)
7. **Platform:** NEXT_PUBLIC_URL (https://founderskillos.xyz)

---

## File Path Reference

### Critical Governance Files
- `c:\Dev\SkillOS\.agents\rules\SKILLOS_STATE.md` — Ground truth and current state
- `c:\Dev\SkillOS\.agents\rules\PROJECT_WIDE_SYNCHRONIZATION_PROTOCOL.md` — Synchronization protocol
- `c:\Dev\SkillOS\.agents\rules\DATABASE_SAFETY.md` — Database safety rules
- `c:\Dev\SkillOS\.agents\rules\CHANGELOG_AND_UPDATES.md` — Changelog governance
- `c:\Dev\SkillOS\.agents\rules\ui-guidelines.md` — CSS architecture rules
- `c:\Dev\SkillOS\.agents\AUDIT-REPORTS-REFERENCE.md` — Audit report specifications

### Architecture Decisions
- `c:\Dev\SkillOS\.skillos\architecture\decisions\ADR-001-three-state-validation.md`
- `c:\Dev\SkillOS\.skillos\architecture\decisions\ADR-002-sliding-window-rate-limiting.md`
- `c:\Dev\SkillOS\.skillos\architecture\decisions\ADR-003-provider-trust-envelope.md`
- `c:\Dev\SkillOS\.skillos\architecture\decisions\ADR-004-sanitized-health-telemetry.md`
- `c:\Dev\SkillOS\.skillos\architecture\decisions\ADR-005-codebase-audit-before-build.md`

### Root Governance
- `c:\Dev\SkillOS\BUILD_QUEUE.md` — Build tracking
- `c:\Dev\SkillOS\LANE-5-VISION-BACKLOG.md` — Future features
- `c:\Dev\SkillOS\CHANGELOG.md` — Permanent changelog
- `c:\Dev\SkillOS\CONTRIBUTING.md` — Contribution guidelines
- `c:\Dev\SkillOS\CODE_OF_CONDUCT.md` — Community standards
- `c:\Dev\SkillOS\README.md` — Project overview

### Platform Key Files
- `c:\Dev\SkillOS\platform\package.json` — Dependencies and scripts
- `c:\Dev\SkillOS\platform\next.config.ts` — Build configuration
- `c:\Dev\SkillOS\platform\src\proxy.ts` — Edge middleware (rate limiting, session guards)
- `c:\Dev\SkillOS\platform\src\lib\auth.ts` — Authentication logic
- `c:\Dev\SkillOS\platform\src\lib\admin-access.ts` — Admin role resolution
- `c:\Dev\SkillOS\platform\src\lib\rate-limit.ts` — In-memory rate limiter
- `c:\Dev\SkillOS\platform\src\lib\sdk.ts` — SkillOS SDK v1.1.0
- `c:\Dev\SkillOS\platform\src\app\api\mcp\route.ts` — MCP gateway (~2000 lines, 45 tools)
- `c:\Dev\SkillOS\platform\src\components\UserGuideAssistant.tsx` — Floating guide assistant

### CLI & Runtime
- `c:\Dev\SkillOS\cli\package.json` — CLI metadata (v1.3.3)
- `c:\Dev\SkillOS\cli\src\index.ts` — CLI entry point
- `c:\Dev\SkillOS\runtime\package.json` — Runtime metadata (v3.0.2)
- `c:\Dev\SkillOS\runtime\src\index.ts` — MCP stdio server
- `c:\Dev\SkillOS\runtime\server.json` — MCP server metadata

---

## Next Steps for Audit

Based on this inventory, the audit workflow should:

1. **Verify Registry Integrity:** Confirm all 53 skills present, SDS 1.0 compliant, proper tier distribution
2. **Database Safety Compliance:** Verify safety hook active, no destructive commands in scripts, PITR configured
3. **Security Posture:** Run e2e-network-egress tests, verify CSP headers, check provider trust verification, validate HMAC webhook signatures
4. **Accessibility Compliance:** Test keyboard navigation, focus management, aria-live announcements, reduced-motion across UserGuideAssistant, Nav, ChangelogNavBadge
5. **MCP Production Verification:** Confirm 45/45 tools operational (resolve create_workflow blocker with GEMINI_API_KEY)
6. **Environment Variable Audit:** Verify all 17 required vars present in Vercel production (flag missing Stripe keys)
7. **CSS Architecture Compliance:** Scan for globals.css violations, inline style usage, hardcoded viewport units, raw color values
8. **Synchronization Protocol Compliance:** Cross-check skill counts, version numbers, MCP tool counts across all documentation surfaces
9. **Test Coverage:** Run full test suite (35 platform tests, CLI tests, runtime tests), verify 100% pass rate
10. **Build Verification:** Execute `tsc --noEmit` in platform/cli/runtime, confirm zero type errors

---

**Inventory Complete:** 2024-01-XX  
**Total Files Examined:** 20+ governance documents, 5 ADRs, 3 package.json files, multiple key implementation files  
**Status:** READY for downstream audit steps

