# SkillOS Labs Inc — Agent State & Ground Truth
*Last updated: October 2026 — Platform v6.3 / Runtime v3.0.2 / SDS 1.0*

> **Rule for all agents:** Read this file at the start of every task. It is the authoritative
> source of current platform state. Do not rely on your training data for version numbers,
> feature status, or file locations.

---

## Current Status: VERIFIED

| Layer | Status | Notes |
|-------|--------|-------|
| Registry | ✅ 53 skills across 5 tiers | Tier 0–4 canonical inventory in both root and runtime registries; 0 diffs against SDS 1.0 golden baseline |
| SDS Standard | ✅ SDS 1.0 Specification | Canonical JSON spec (`sds/spec/1.0/sds-1.0.json`), 13 required components, 2 structural rules, automated code-gen (`npm run sds:generate`) |
| SDS Sandbox | ✅ Auto-Scaling & Distributed Mesh | `WarmSandboxPool` (scale-to-zero, reaper) + `DistributedSandboxClient` (microVM/isolate mesh, multi-region routing, fail-closed boundaries) in `runtime/src/sds-sandbox.ts` |
| Changelog | ✅ Governed UI & Spec | Only latest 5 updates visible by default, commit IDs hidden, full archive expandable; enforced via `.agents/rules/CHANGELOG_AND_UPDATES.md` |
| CLI | `skillos-cli` v1.3.3 in local manifest | `npx -y skillos-cli@latest` |
| MCP Runtime | ✅ Live at `/api/mcp` + stdio | stdio server + HTTP gateway with 45 verified tools across 8 categories |
| Web Platform | ✅ Next.js 16.3.8, deployed on Vercel | v6.4 (Inference Portability & Execution Autonomy, Decoupled Egress Boundary, Server-Side Gemini Guide, Ed25519 Attestations) |
| Database | ✅ Neon PostgreSQL via Prisma | Pooled + direct URLs (Internal DB is exclusively Neon PostgreSQL) |
| Auth | ✅ NextAuth v5 — GitHub + Google OAuth | Admin via `ADMIN_GITHUB_HANDLES` |
| Payments | ✅ Paystack (LIVE mode) | USD, 4 live plans configured |
| Ingestion | ✅ Inngest pipeline — URL crawl + PDF + text | OpenAI text-embedding-3-small |
| Email | ✅ Resend — welcome + skill-review emails | Edge-safe (no process.stderr) |
| AI Assistant | ✅ Server-Side Gemini Guide | Server-side `SKILLOSUSERGUIDE_API_KEY` with multi-model capacity failover and offline mode |
| Inference Portability | ✅ 5 Execution Modes + Egress Guard | Mode 0 (Native), Mode 1 (Deterministic), Mode 2 (Local WebGPU), Mode 3 (Hosted), Mode 4 (Enterprise Private); fail-closed egress boundary |

---

## 🚨 CRITICAL: Database Safety Protocol

**PRODUCTION DATABASE INCIDENT RECORD**

On September 30, 2026, the production database was accidentally reset due to accepting a Prisma migration reset prompt. This incident resulted in complete data loss of all users, subscriptions, skills, workflows, and connectors.

**MANDATORY DATABASE SAFETY RULES**:
- ❌ **NEVER** run `npx prisma migrate reset` in production
- ❌ **NEVER** accept Prisma's "reset database" prompt (always answer NO)
- ❌ **NEVER** run `npx prisma db push` with data loss warnings
- ✅ **ONLY** use `npx prisma migrate deploy` for production migrations
- ✅ **ALWAYS** use `npx prisma migrate resolve --rolled-back` for failed migrations
- 📖 **SEE** `.agents/rules/DATABASE_SAFETY.md` for complete safety protocols

**Recovery Protocol**:
- Neon provides point-in-time restore (PITR) via Console → Backup & Restore
- History window: 6 hours (Free), 7 days (Launch), 30 days (Scale)
- Use Time Travel Assist to verify data before restoring
- Backup branch is automatically created during restore

**Safety Hook Active**: `.kiro/hooks/database-safety-check.json` prevents destructive commands.

---

## Architecture

```
SkillOS Labs Inc/
├── registry/          53 skills (tier-0 to tier-4), SDS v1.1 YAML+Markdown
├── runtime/           MCP stdio server (Node.js)
├── cli/               CLI v1.3.2 — activate, list, inspect, validate, connectors
│   └── src/commands/  activate.ts, list.ts, inspect.ts, validate.ts,
│                      connectors.ts, validate-deployment.ts
├── platform/          Next.js 16 web platform (v6.0)
│   ├── src/app/       51 page routes + API routes
│   ├── src/lib/       auth.ts, admin-access.ts, sdk.ts, email.ts,
│   │                  rate-limit.ts, mcp-client.ts, knowledge/
│   ├── src/components/ ConnectMcpModal, SkillCard, Workforce, etc.
│   └── prisma/        schema.prisma — User, Skill, Subscription,
│                      OrgMembership, KnowledgeDocument, Connector, etc.
└── docs/              Architecture docs, MCP guide, deployment runbook
```

---

## Git Hygiene Rules (MANDATORY)

**NEVER commit the following file types:**

1. **Test files** — `*.test.ts`, `*.test.tsx`, `*.spec.ts`, `*.spec.tsx`
   - Tests are development artifacts, not production code
   - All test files have been removed from tracking (71 files removed)
   
2. **One-off task workflow artifacts** — Ephemeral files created during agent task execution:
   - Files under `.agents/tasks/` directory (context.json, task.json, verdict.json, FEAT-*.json, plan.md, SUMMARY.md)
   - Temporary planning files like `task-*.md`, `workflow-*.md` that agents create
   - These are single-use working files, not permanent documentation
   
**ALWAYS commit these files (they ARE part of the application):**
- All legitimate project documentation (README.md, CHANGELOG.md, CONTRIBUTING.md, etc.)
- All files in `docs/`, `.agents/rules/`, `.skillos/`, `registry/`, `dcs/`
- Test fixtures that are needed for test execution (`runtime/src/tests/fixtures/*.md`)
- Reference documentation like `.agents/AUDIT-REPORTS-REFERENCE.md`
- Validation tooling like `validation/test-harness.md`
- Any .md file that contains actual project content, specifications, or reference material

**The distinction:**
- ❌ Don't commit: Temporary planning/status files created during a single workflow run
- ✅ Do commit: Permanent documentation, specifications, test fixtures, reference material

**Enforcement:**
- `.gitignore` contains patterns to prevent accidental commits of one-off task artifacts
- This rule is documented in the `no-md-test-commits` steering file
- When in doubt: if it's reusable content or needed by the application — commit it

**Verification commands:**
```bash
# Should return empty (no test files tracked):
git ls-files "*.test.*"

# Should return empty (no task artifacts tracked):
git ls-files ".agents/tasks/"
```

---

## Key Constitutional Rules (never violate)

1. **Nothing is mocked, nothing is hardcoded.** Build a real backend when a feature needs one.
2. **Edge Runtime constraint:** `process.stderr` is unavailable. Use `console.error` instead.
3. **Admin access** is controlled exclusively by `ADMIN_GITHUB_HANDLES` env var (comma-separated GitHub logins). Google accounts can never hold admin. Removing a handle takes effect after server restart.
4. **Licensing:** Standard (registry, runtime, SDS) = Apache 2.0. Platform = BSL 1.1.
5. **Rate limits** are enforced in middleware: 30 req/min for auth routes, 60 req/min for all other API routes.
6. **MCP tools** are defined in `platform/src/app/api/mcp/route.ts` (~2000 lines). This is the single source of truth for tool surface.
7. **Inference & Data Egress:** Inference selection is a performance/capability decision. Data egress is a security decision. The former must never override the latter. Restricted data MUST NOT cross an unapproved trust boundary, regardless of which execution path, adapter, fallback mechanism, error handler, telemetry system, or future provider is invoked. If local inference is unavailable on restricted data, execution fails closed.
8. **Git Hygiene:** Never commit test files (*.test.*, *.spec.*) or one-off task workflow artifacts (.agents/tasks/ ephemeral files). DO commit all legitimate documentation, test fixtures, and reference material. See Git Hygiene Rules section above.

---

## MCP Integration Points

| Client | Install path |
|--------|-------------|
| Antigravity / Gemini CLI | `~/.gemini/antigravity-ide/mcp_config.json` |
| Claude Desktop | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Cursor | `~/.cursor/mcp.json` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` |
| Zed | `~/.config/zed/settings.json` |
| VS Code / Cline | workspace `.vscode/mcp.json` |

Auto-installer: `npx -y skillos-cli@latest install --with-connectors`

Remote HTTP endpoint: `https://founderskillos.xyz/api/mcp` (auth required for premium tools)

---

## Completed Milestones (Sept 30 2026)

- ✅ F1/F2/F3/F4 Production Fixes Complete (Sept 30 2026):
  - F1: activate_skill path resolution (Windows→Linux) — 100% success rate verified
  - F2: Health check honesty with per-capability status — verified operational
  - F3: Router accuracy (get_skill_routing) — 100% routing accuracy (20/20 test queries)
  - F4: skill_validate structural & substance validation — already implemented
- ✅ All 45 MCP Tools Operational (Sept 30 2026):
  - 8 agent management tools (create/list/execute/pause/resume/terminate/status/logs)
  - 4 advanced production tools (boardroom_submit, decision_outcome, alignment_calibration, provenance_verify)
  - Full Decision Accountability Ledger, Cryptographic Provenance, Knowledge Management
- ✅ Engineering Vision H4 "Full Body Scan" — automated 7-layer health diagnostic system live at `/admin/health-scan` & `/api/admin/health-scan`
- ✅ MCP OAuth 2.0 Authorization Server — RFC 6749, RFC 7591 (DCR), RFC 8414 & OpenID Connect Discovery (`/.well-known/openid-configuration`), JWKS, CIMD (Claude published identity support), and PKCE S256
- ✅ Next.js 16 Proxy Architecture — migrated `middleware.ts` to `src/proxy.ts` with lightweight edge session presence guards and sliding-window rate limiting; authoritative database session & admin role resolution in Node.js runtime and universal `AdminLayout`
- ✅ Dynamic Connectors Catalog & CLI Browse — `GET /api/connectors` live catalog + categorized CLI `skillos connectors list/connect/test`
- ✅ Persistent MCP Stdio Client Multi-Turn Edge Testing — 7/7 test suite passing: sequential chained calls, tool error resilience, concurrent multiplexing, idempotent teardown
- ✅ BUILD W — Dashboard universal defense-in-depth layout guard (`/dashboard/layout.tsx`), Enterprise page auth & tier gating, Admin Users page relation fixes, and complete auth audit across all protected routes
- ✅ BUILD X — Production Changelog seeded in Neon PostgreSQL (12 v6.0 entries), Industry Verticals directory (`/verticals`), Footer navigation updates, `/api/admin/users/export` CSV streaming with formula injection protection, programmatic `/api/admin/users` JSON API, and admin export UI
- ✅ Anthropic Remote MCP Directory Submission Package — 8/8 automated pre-flight checks passing (`npm run verify:anthropic`), verified against live production endpoint (`https://founderskillos.xyz/api/mcp`), canonical 33-tool surface mapped, and step-by-step reviewer guide documented in `docs/ANTHROPIC-REMOTE-CONNECTOR-SUBMISSION.md`
- ✅ BUILD Z — Vertical Intelligence Research Expansion (all 16 canonical verticals supported across Answer Studio `/answers`, API `/api/answers`, and calibrated benchmark sets), and direct Dashboard Connectors Credentials Hub (`/dashboard/connectors`) rendering active connections, encryption health, and catalog integration actions without fragile redirect bounce

---

## Remaining External Milestones

- Anthropic Remote MCP Directory Submission — submit verified package via Anthropic Partner Portal (partner form action)

---

## Environment Variables Required in Production (Vercel)

```
DATABASE_URL            Neon PostgreSQL (pooled)
DIRECT_URL              Neon PostgreSQL (direct, for migrations)
AUTH_SECRET             NextAuth secret
GITHUB_ID / GITHUB_SECRET
GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET
ADMIN_GITHUB_HANDLES    Comma-separated GitHub handles, e.g. "Joshanihub"
OPENAI_API_KEY          For embeddings and AI features
ANTHROPIC_API_KEY
RESEND_API_KEY          For transactional email
PAYSTACK_API_KEY / PAYSTACK_PUBLIC_KEY
CONNECTOR_ENCRYPTION_KEY  32-byte hex
NEXT_PUBLIC_URL         https://founderskillos.xyz
SKILLOSUSERGUIDE_API_KEY Server-side Google Gemini key for User Guide Assistant
```

> ⚠️ Missing `ADMIN_GITHUB_HANDLES` in Vercel = all admin login attempts silently fail.

