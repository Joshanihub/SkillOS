# SkillOS Labs Inc — Definitive Master Implementation Guide
## All Sessions · All Audits · Full Vision · Verified September 2026

> **This is the single document.** It supersedes every previous guide across
> all sessions, all accounts, and all AI assistants. Where anything conflicts
> with this document, this document wins. Where this document conflicts with
> verified audit evidence, the audit wins — update this document.
>
> **Constitutional Rule (above everything):**
> Nothing is mocked. Nothing is hardcoded as fake data. Nothing is simulated.
> Build the backend when a feature needs one.
> Return INCONCLUSIVE when evidence is incomplete.
> Return a structured error when a provider is absent.
> Never manufacture a verdict. Never fabricate a score. No exceptions.

---

## FOUNDER IDENTITY

- **Name:** Joshua Amani
- **Location:** Nairobi, Kenya
- **Background:** Self-taught developer. Never formally employed. Taught himself everything from first principles.
- **Mission:** Build SkillOS Labs Inc as the world's first open, auditable AI skill operating system with cryptographic provenance, model-agnostic execution, and uncompromising engineering discipline.

---

## SYSTEM ARCHITECTURE & STACK

| Component | Verified Specification | Notes |
| :--- | :--- | :--- |
| **Framework** | Next.js `16.3.8` (App Router) | Turbopack default bundler |
| **Runtime** | Node.js `22.x` (LTS) | ESM native |
| **Language** | TypeScript `5.9.3` | Strict mode enabled, `^5.6.3` declared |
| **UI Core** | React `19.0.0` + Tailwind CSS v4 | CSS variables design system, Parchment (#FAF7F2) & Saffron (#E8601F) |
| **Iconography** | `@phosphor-icons/react` | **Strictly enforced: zero emoji chrome, zero raw SVGs** |
| **Database** | PostgreSQL (Neon Cloud) | Prisma ORM `5.22.0`, pooled + direct connections |
| **Authentication** | Auth.js (`next-auth` `5.0.0-beta.32`) | GitHub OAuth + API Bearer key authentication |
| **Event Pipeline** | Inngest `4.20.0` | Background workflow runs, scheduled feed ingestion |
| **Licensing** | Dual Licensed | Apache 2.0 (Standard, Registry, Runtime) · BSL 1.1 (Platform) |

### Verified Codebase Inventory (September 2026 Audit)
- **Active Skills:** 53 canonical skills across Tiers 0 to 4 in `registry/` (Tier 0: 6, Tier 1: 27, Tier 2: 8, Tier 3: 10, Tier 4: 2)
- **Application Pages:** 51 `page.tsx` routes in `platform/src/app`
- **API Handlers:** 68 `route.ts` endpoints in `platform/src/app/api`

---

## DEFINITIVE AUDIT STATUS — ALL 19 REPAIRS

As verified during the comprehensive repository audit, all 19 historical repairs have been resolved, verified against tests, and committed:

### Security Tier (Repairs 1–9) — ✅ ALL RESOLVED
1. **REPAIR 1 (`/api/test-runner`):** Route completely purged. Zero unauthorized execution surface.
2. **REPAIR 2 (`/api/mcp/activate`):** Full 7-step entitlement gate enforcing plan tiers, rate limits, and audit logging.
3. **REPAIR 3 (`/skills/[skillName]`):** 3-layer access gating (`unauthenticated`, `insufficient_plan`, `entitled`).
4. **REPAIR 4 (`/api/skills`):** Plan and API key scope filtering scrub premium content from unauthorized callers.
5. **REPAIR 5 (`/api/mcp/memory`):** Strict session scoping to `session.user.id`; client-provided user IDs rejected.
6. **REPAIR 6 (`/api/studio/submit`):** Skill proposals do not forge admin audit logs; logging deferred to review.
7. **REPAIR 7 (`/api/health`):** Database exceptions sanitized; returns `{ status: "degraded", error: "Database connectivity check failed", code: "DATABASE_UNAVAILABLE" }` (HTTP 503). Public callers receive sanitized status without leaking DB row metrics; authenticated admins receive detailed telemetry.
8. **REPAIR 8 (Safe Login Redirect):** `isSafeRedirect()` verifies relative URLs on the server to prevent open-redirect exploits.
9. **REPAIR 9 (Billing Webhook):** Returns HTTP 400 on signature failures and HTTP 500 on execution exceptions.
10. **REPAIR 10F (Content-Security-Policy):** Strict CSP configured in `next.config.ts` covering scripts, styles, Google fonts, Stripe SDK/frames, and avatar sources.
11. **REPAIR 20 / REPAIR 10B (API Rate Limiting):** Sliding window rate limiter in `src/lib/rate-limit.ts` wired into `src/proxy.ts` enforcing limits with standard RFC headers and RULE 7 HTTP 429 contract.

### Integrity Tier (Repairs 10–14) — ✅ ALL RESOLVED
10. **REPAIR 10 (Encryption Key Check):** Validates 64-char hex non-zero key in `connector-crypto.ts`; renders accessible warning banner in `ConnectorGrid.tsx`.
11. **REPAIR 11 (Sync Registry Cleanup):** Stale database records absent from the filesystem are deleted during `sync-registry.ts`.
12. **REPAIR 12 (Seed Slug Parity):** All seeded template skill references align with frontmatter `skill_name` values.
13. **REPAIR 13 (Studio Permissions-Policy):** `next.config.ts` overrides global policy for `/studio(.*)` to enable camera/microphone.
14. **REPAIR 14 (Lint Configuration):** `eslint-config-next: ^16.0.0` configured and passes with zero errors/warnings.

### Consistency & Accessibility Tier (Repairs 15–19) — ✅ ALL RESOLVED
15. **REPAIR 15 (Single `<main>` Rule):** Root layout owns `<main id="main-content">`; `/privacy` and `/terms` use `<article>`.
16. **REPAIR 16 (Dual Licensing Messaging):** Terms, landing pages, and footers clearly communicate Apache 2.0 / BSL 1.1 dual licensing.
17. **REPAIR 17 (Draft Disclosures):** Pre-production draft notice badges active on terms and privacy disclosures.
18. **REPAIR 18 (Application Boundaries):** Complete app-level boundary suite operational: `error.tsx`, `not-found.tsx`, `global-error.tsx`, and `loading.tsx`.
19. **REPAIR 19 (CSS Custom Properties):** All 9 custom design tokens (`--surface-0`, `--warning`, `--error`, `--error-subtle`, `--error-border`, `--space-7`, `--space-28`, `--tier-2`, `--tier-4`) defined in `:root` and dark mode.

---

## CORE WORKING RULES

- **RULE 1:** Security Tier always comes first.
- **RULE 2:** Work one item at a time. Verify with tests before proceeding.
- **RULE 3:** Read the real file first. Never assume file paths, imports, or versions.
- **RULE 4:** Do NOT generate color values, font choices, or spacing values. All visual design tokens belong to Joshua.
- **RULE 5:** `@phosphor-icons/react` ONLY. No emojis as chrome. No raw SVGs.
- **RULE 6:** Exactly ONE `<main>` per page, owned by the root layout `src/app/layout.tsx`.
- **RULE 7:** API Error Contract: `{ error: string, code: string }` with SCREAMING_SNAKE_CASE codes.
- **RULE 8:** No fabricated metrics, mock verdicts, or hardcoded scores.
- **RULE 9:** Respect the 3AM Test: An engineer on call must be able to diagnose errors in 2 minutes without reading docs.
- **RULE 10:** Respect the Successor Test: Decisions and architecture must be understandable from the code and documentation alone.
- **RULE 11:** Joshua executes all commits. AI pair programmer provides commit messages and verification proof.
- **RULE 12:** Cross-tier dependencies must be declared in frontmatter and verified against the standard.

---

## COMPLETED BUILD BACKLOG (BQ-01 — BQ-12)

- **BQ-01:** Background Queue Worker for Workflow Execution (Inngest v4)
- **BQ-02:** Live TCP Database Connectivity Probe (`pg` & `mysql2` network handshakes)
- **BQ-03:** Decision Accountability Audit Stream Export (HMAC-SHA256 webhooks)
- **BQ-04:** Multi-Provider Model Resilience & Automatic Capacity Failover (Anthropic → Gemini → OpenAI → Mistral → OpenRouter)
- **BQ-05:** Persistent Knowledge Document Store (`KnowledgeDocument` Prisma model)
- **BQ-06:** Live Knowledge Ingestion API + Async Scraping Pipeline (`/api/knowledge/ingest`)
- **BQ-07:** Workflow Knowledge Grounding (Concurrent evidence retrieval & prompt enrichment)
- **BQ-08:** Scheduled RSS/Atom Feed Ingestion Engine (Automated hourly cron)
- **BQ-09:** Knowledge Store Admin UI & Management API (`/dashboard/knowledge`)
- **BQ-10:** Semantic Vector Embeddings & Hybrid Similarity Retrieval (Local dense 256-dim + OpenAI + Gemini)
- **BQ-11:** Transactional Email via Resend — Welcome, upgrade receipt, contribution approval/rejection. All 4 functions live with HTML templates. 3 call sites wired: `auth.ts` (createUser), `admin/contributions/[id]/route.ts` (approve/reject), `billing/webhook/route.ts` (checkout.session.completed). Fire-and-forget pattern; email failures never abort primary transactions.
- **BQ-12:** Native PostgreSQL Memory Storage & Array Querying — `MemoryRecord.tags` migrated from JSON string to native PostgreSQL `text[]` (`String[]` in Prisma schema). Replaced string parsing and `JSON.stringify` across `memory.ts`, `seed.ts`, `rules/route.ts`, and `rules/page.tsx` with native array operators (`has`, `hasSome`). Enhanced `SkillOSClient.getProjectMemory` and `POST /api/mcp/memory` to support tag, tags, and multi-field case-insensitive search with full metadata return. Zero data loss on live Neon database.
- **BQ-13:** Billing workspace — `/dashboard/subscription` supports monthly/annual selection and structured failures. Stripe uses its Customer Portal. Paystack hosted checkout verifies the exact local payment attempt server-side before entitlements change, prevents duplicate active subscriptions, and routes plan changes to billing support until self-service management is implemented. USD prices are Pro $19/month or $190/year and Team $79/month or $790/year. Tests are in `billing.test.ts`; live credentials and webhook delivery still require operator verification.

---

*Verified & Synchronized against Repository HEAD — September 2026.*
