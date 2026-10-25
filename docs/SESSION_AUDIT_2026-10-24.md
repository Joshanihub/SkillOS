# SkillOS Session Audit

**Status:** DRAFT — readiness checkpoint, not a release sign-off
**Owner:** SkillOS builder (accountable); prepared by Codex
**Date:** 2026-10-25 (Africa/Nairobi)
**Version:** 2.6

This report consolidates the work and decisions recorded in this session and supersedes earlier status snapshots in [SESSION_AUDIT_2026-10-23.md](SESSION_AUDIT_2026-10-23.md). Detailed implementation history remains in [RELEASE_READINESS_AUDIT.md](RELEASE_READINESS_AUDIT.md). A passing local suite, a populated temporary database, and a reachable public endpoint do not by themselves establish production readiness.

## Current continuation checkpoint — 2026-10-25 15:01 UTC

**Branch reconciliation:** the working tree is clean on local `main` at
`e74c6a8`, 15 commits ahead of `origin/main`. Every named local and remote
`codex/*` branch has zero commits absent from `main`; `git worktree list`
contains only the main checkout. There is no unique worktree implementation to
merge. GitHub CLI is unavailable in this environment, so PR #3 was not inspected
or merged. No push or deployment was made.

**Current public production checks, read-only:** at approximately
`2026-10-25T14:56Z`, `/api/mcp` returned HTTP **200**, advertised
`stateless-streamable-http`, **49** tools, **54** skills, and both protocol
versions `2026-07-28` and `2025-03-26`. `/api/health` returned HTTP **207**;
database, registry, and skill catalog were operational, with
`degradedServices=["cas-storage"]` as the only public degradation. `/changelog`
returned HTTP **200**, while `/api/changelog` returned zero public entries and
`/api/changelog/latest` returned `entry: null`.

**Update detail-link recheck:** the production legacy URL
`/marketplace/skills/agentic_orchestrator` returned HTTP **307** to
`/skills/agentic-orchestrator`; both underscore and hyphen canonical skill URLs
returned HTTP **200**. The specific marketplace skill path in the supplied
screenshot therefore does not reproduce a production 404 at this checkpoint.
The local `localhost:3000` server was not listening, so the exact local tooltip
click could not be reproduced. The temporary Neon read-only snapshot had **54**
skills, **0** public changelog entries, **0** update events, and **35** applied
migrations. The empty release feed is a data state; no release history was
fabricated to populate it.

**Approved OAuth migration and verification:** the approved migration
`20261024120000_oauth_token_revocation_and_replay_protection` is already applied
on the configured temporary Neon target (recorded completion:
`2026-10-24T14:29:54Z`). No migration was needed in this continuation. OAuth
PKCE, token redemption, token-family revocation, and `oauth-security` checks
passed **15/15** with the real PostgreSQL revocation integration enabled against
that Neon target. The integration inserted synthetic OAuth rows and removed
them in cleanup; a follow-up query found **zero** leftover test users, clients,
refresh tokens, or access-revocation records. This validates the route handlers
and persisted token-revocation contract, not a browser-based third-party OAuth
authorization flow.

**Security-control scope:** the production API uses the durable kill-switch
store, whose vote path checks active registered trustees and verifies their
Ed25519 signatures before recording consensus. The separate process-local
`kill-switch.ts` map is documented as a development prototype; its PKCS#11 path
is explicitly unsupported. Neither that hardware-signing path nor the global
control's live provider deployment was exercised in this continuation.

**Release status:** no current public MCP degradation was observed; CAS remains
the one public health degradation. The current live detail-link check passed,
but the exact local click remains unverified. The activation-gate commit and
other local work remain unpublished, the deployed source SHA is unknown, and
full workflow tenant isolation, real model execution, provider-backed billing,
CAS durability, and the exhaustive page/API/placeholder/accessibility/scale
audit remain open. Temporary Neon was read for this checkpoint; OAuth E2E test
rows were created and removed. No Vercel setting, production configuration, or
public deployment was changed.

## MCP health-banner latency fix — 2026-10-25

An authenticated production timing probe measured `system_health` at roughly
11.6 seconds for the tool call. The health probe had used a single three-second
budget for both endpoint reachability and the authenticated tool, so a healthy
but slow MCP call could be reported as `mcp-runtime` degraded in the signed-in
banner. The probe now keeps a three-second reachability budget and uses a
bounded 15-second budget for the authenticated read-only tool. This preserves a
fast down-endpoint signal while preventing that measured false positive.

Focused health/MCP tests passed **20/20**, `npm run test:mcp` passed its 32 SDK,
37 route/helper, and disposable-PostgreSQL checks, `npm run build:local`
generated **116/116** routes, and the full platform suite passed **1,014/1,014**
executable tests (**1,023 total, 9 explicit skips**). The production environment was not changed by this
code commit; CAS remains the only degraded service in the latest public health
response.

## Final public production read-only check — 2026-10-25 00:51 UTC

`https://founderskillos.xyz/api/mcp` returned HTTP **200** with `status=ok`,
`stateless-streamable-http`, protocol versions `2026-07-28` and `2025-03-26`,
**49** tools, and **54** skills. `https://founderskillos.xyz/api/health`
returned HTTP **207** with `status=degraded` and
`degradedServices=["cas-storage"]`; MCP was not listed as degraded. This is a
public read-only check of the deployed endpoint. It does not prove an
authenticated activation, workflow execution, quota boundary, tenant
isolation, provider round trip, or CAS durability, and the local 15-second
authenticated-probe fix is not deployed until the local commits are published.

## Self-service account export — 2026-10-25

The previously disclosed export gap is now implemented end to end. An
authenticated browser can download `/api/user/data-export` from Dashboard →
Settings. The JSON export includes the account profile, preferences, workflows
and run records, answers and evidence, recordings and drafts, memory and
project intelligence, billing records, support tickets, agent records,
organization membership, usage, and other owner-scoped records. API-key
hashes, OAuth/provider tokens, encrypted connector credentials, private signing
keys, private CAS object keys, and internal administrator audit records are
excluded. Recursive JSON sanitization is defense in depth for credential-shaped
fields.

The route requires an authenticated session, uses `Cache-Control: no-store`,
returns a download attachment, and fails with the standard error envelope when
storage is unavailable. Tests passed **4/4**, including a real local-Postgres
integration that created and removed a synthetic account and proved the API-key
hash was not exported. The full regression and production build also passed;
no production setting, migration, or row was changed. Account deletion,
answer-history deletion, recording deletion, and configurable retention remain
separate unimplemented controls and are still disclosed as such.

## Continuation checkpoint — 2026-10-25

**Repository state:** local `main` contains workflow catalog fixes `4865856` and `703bdb0` plus the MCP health-banner fix `2797eee`, and is ahead of `origin/main`; the current tip and exact ahead count are available from Git. The named local `codex/*` branch tips are all ancestors of `main`; `git worktree list` contains only the main checkout, so there is no worktree-only implementation to merge. No push, Vercel setting change, or production database write was made in this continuation.

**MCP and workflow verification:** `npm run test:mcp` passed, including 49-tool inventory, 32 MCP SDK checks, legacy and modern route tests, and a disposable PostgreSQL route test that applied 35 migrations and removed its isolated database. `npm run test:workflows` passed 54/54. The local production build passed with 116/116 generated pages/routes. The modern route uses the official MCP TypeScript SDK v2 adapter while preserving the existing owner, entitlement, origin, quota, and activation-gate logic; it does not duplicate business authorization.

**Database evidence:** a read-only comparison against the repository-loaded Neon target found 54 registry skills, 54 matching database rows, no registry-only or database-only names, and no rows blocked by `featureFlag=false`, `draft`, or `deprecated` status. `npx prisma migrate status` reported all 35 migrations applied. No row was changed by this checkpoint. The current target was treated as active for development verification; its provider identity was not printed or independently matched to the future quota-reset database.

**CLI/runtime verification:** the CLI and runtime suites passed (CLI 36/36, runtime 68/68), registry integrity and the 65-file mirror check passed, and `node cli/dist/index.js doctor` completed a real stdio initialize/tools-list handshake with 8 local tools and 54 skills. The CLI doctor now uses a named 15-second cold-start bound, inherits the selected local entry environment, and reports an early runtime exit instead of waiting indefinitely. Source change: `cli/src/installer.ts`.

**Focused platform verification:** billing portal 11/11, health 23/23, changelog 12/12, CAS/truthfulness 47 passed with 1 provider-dependent Redis test skipped, registry artifacts 5/5, documentation propagation passed, TypeScript and changed-file lint passed, and `git diff --check` passed. The current-source full platform suite completed **1,023 tests: 1,014 passed, 0 failed, 9 skipped**; the SDK suite completed **32/32**. The nine skips are explicit provider or hosted-database checks (real Redis, hosted Neon activation/checkpoint/graph, OAuth migration, Paystack refund persistence, Stripe invoice persistence, and billing preference persistence), not simulated successes.

**Public read-only probes at 2026-10-24 22:14 UTC:** `https://founderskillos.xyz/api/mcp` returned HTTP 200 with `stateless-streamable-http`, 49 tools, and 54 skills; `/api/skills` returned HTTP 200; the legacy Agentic Orchestrator path redirected to the canonical `/skills/agentic-orchestrator` route and completed with HTTP 200. Public `/api/health` returned HTTP 207 with database, registry, and skill catalog operational and `casStorage=not_configured` as the only public degraded service. These probes did not perform an authenticated production tool call or mutate production data.

**Remaining release gates:** configure and verify durable CAS credentials; verify quota-boundary and durable activation telemetry behavior; verify the signed-in admin banner and same-origin health probe; run a wrong-owner/tenant workflow denial; verify at least one real model/provider execution; run provider-backed billing and connector checks; and complete the page/API/static/mock/duplicate/accessibility/load audit. The authenticated modern production read-only MCP call and one authenticated production activation are now verified, but workflow execution, tenant isolation, external providers, and CAS remain separate gates. These are evidence gaps or provider prerequisites, not claims of hidden success. The empty changelog/update feed remains a valid data state when no rows exist; release history must not be fabricated to hide it.

## Fresh authenticated modern MCP canary — 2026-10-24 23:50 UTC

- `https://founderskillos.xyz/api/mcp` returned discovery HTTP **200** with
  `protocolVersion=2025-03-26`, `supportedProtocolVersions=[2026-07-28,2025-03-26]`,
  **49** tools, and **54** skills.
- The official modern MCP client negotiated the modern protocol, listed all 49
  tools, and completed the read-only `system_health` call with HTTP success. The
  caller was authenticated as `platform_owner` on the Enterprise plan. The
  returned health report confirmed database SELECT 1, registry integrity,
  entitlement metadata coverage, and connector catalog availability.
- The health report explicitly says it did not run skill activation, an external
  provider request, a workflow, or full conformance. No production mutation was
  made by this canary.
- Public `/api/health` at the same checkpoint returned HTTP **207** with
  `casStorage=not_configured` as the only degraded service. CAS remains the
  outstanding public health configuration, not an MCP transport failure.

## Fresh authenticated production activation canary — 2026-10-25 00:28 UTC

Using the user-scoped API key from the local environment without printing or
persisting the secret, the official MCP client connected to the deployed
`/api/mcp`, listed **49** tools, resolved the live
`agentic_workflow_specialist` registry entry, and called `activate_skill`. The
response was not an MCP error and contained the immutable `Artifact SHA-256`
proof. This verifies one owner-authenticated activation through the deployed
entitlement and publication gate. It does not prove the quota boundary,
durable telemetry flush, workflow execution, or another tenant's isolation;
those remain separate checks.

The direct `/api/mcp/activate` route also returned `404 SKILL_NOT_FOUND` for a
nonexistent skill, with no activation response or quota warning, confirming the
publication check runs before entitlement consumption on that path. The stale
browser links now return `307` to `/skills/agentic-orchestrator`, and the
canonical route returns `200`; the earlier 404 was from the stale deployed
route state.

## Workflow Studio catalog truthfulness — 2026-10-25

The starter templates and custom-skill selector previously contained remembered
identifiers such as `support_triage`, `security_auditor`, `fact_checker`, and
`compliance_officer` that are not present in the verified registry. A user could
therefore compose a workflow that appeared valid and only failed when the API
validated its stages. Commits `4865856` and `703bdb0` remove that duplicated
static catalog from both the builder and the DAG editor.

The workflow page now loads `getAllSkills()` on the server and passes only the
canonical identifier, display name, tier, and domain to the client. Template
roles resolve hyphen/underscore aliases to the live identifier; unresolved roles
disable the template and explain why. Custom and AI-designed workflows cannot
save until every stage has catalog evidence, and tier labels come from the live
skill metadata. The DAG editor receives the same catalog and displays an
unavailable persisted stage without offering stale replacement identifiers. Four
resolver/template regression tests cover alias resolution, live identifiers,
and fail-closed missing-role behavior.

Verification for this change: the focused resolver tests passed **4/4**;
`npm run test:workflows` passed **54/54**; `npm run test:mcp` passed the 49-tool
inventory, **32/32** SDK checks, **37/37** MCP/helper checks, and its disposable
PostgreSQL activation-gate test; `npm run build:local` generated **116/116**
routes; TypeScript, changed-file ESLint, and `git diff --check` passed.

## Current-source regression rerun — 2026-10-25

The full local platform suite was rerun after the current workflow catalog,
health-probe, account-export, and documentation changes. `npm run test:all`
completed **1,023 tests: 1,014 passed, 0 failed, 9 skipped**; the SDK suite completed **32/32**. The nine
skips remain explicit hosted/provider checks (real Redis, hosted Neon
activation/checkpoint/graph, OAuth migration, Paystack refund persistence,
Stripe invoice persistence, and billing preference persistence). The run used
the local verification path and did not change production settings, deploy
code, or write database rows. This is stronger current-source regression
evidence, but it does not close the production CAS, quota-boundary/telemetry,
provider-execution, workflow, or tenant-isolation gates listed above.

## Targeted production-source truthfulness scan — 2026-10-25

A source scan of non-test runtime paths found no simulated success response or
hidden mock fallback in the MCP, workflow, CLI, registry, billing, or provider
execution paths reviewed. Missing credentials and unavailable providers fail
closed. The scan did find explicitly documented capabilities that are still
unsupported: CAS until its storage credentials are configured; enterprise SSO,
VPC residency, customer SIEM streams, and private registries; self-service
account/data deletion and export; and some Paystack subscription lifecycle
changes. Those messages are accurate product boundaries, not completed
implementations, and remain launch-scope decisions.

## Fresh authenticated production canary — 2026-10-24 22:41 UTC

**Production read-only MCP result:** a user-scoped API key loaded from the local environment (the secret was not printed) completed the legacy Streamable HTTP `system_health` call with HTTP 200. The response identified the caller as an authenticated `platform_owner` on the Enterprise plan; `tools/list` exposed 49 tools, including `activate_skill`. This proves the deployed legacy path can authenticate and execute a read-only tool. It does not prove activation, writes, quota mutations, or tenant isolation.

**Modern protocol result:** the public discovery response still reports only `protocolVersion=2025-03-26` and does not include the local implementation's `supportedProtocolVersions` field. A read-only modern `2026-07-28` request was rejected with HTTP 400. The modern SDK adapter is therefore verified locally but not present in the deployment observed by this probe; deploy identity and source SHA remain unverified.

**Current public status:** `/api/health` returned HTTP 207 with `casStorage=not_configured` and `degradedServices=["cas-storage"]`; `/api/mcp` returned HTTP 200 with 49 tools and 54 skills; `/api/skills` and `/changelog` returned HTTP 200. No production mutation was made.

**Branch reconciliation:** `git worktree list` contains only the main checkout. The tracked readiness, hardening, health-containment, and workflow branches contain no commits absent from `main`; there is no worktree-only implementation to merge. Current local `main` is clean at `29d3b8f` and six commits ahead of `origin/main`.

## Latest continuation — 2026-10-24 22:54 UTC

**Model provenance integrity:** the Agent Passport model-certification registry no longer treats placeholder strings as proof of certification. Custom receipts now carry an Ed25519 key identifier, public key, and signature over a canonical manifest; verification, listing, batch anchoring, and checkpoint verification fail closed when that receipt cannot be validated. The built-in placeholder manifests therefore remain unavailable until independently signed certification receipts are registered. Regression coverage is in `platform/src/lib/agent-passport/model-provenance.test.ts`; commit `aaf3297` contains the source and test.

**Final local verification for this continuation:** `npm run test:all` completed **1,009 tests: 1,000 passed, 0 failed, 9 skipped**; the SDK suite completed **32/32**. `npx tsc --noEmit`, changed-file ESLint, and `git diff --check` passed. The skipped cases remain explicit provider or hosted-database checks and are not counted as operational proof. No production setting, deployment, or database row was changed.

**Current repository state:** local `main` is clean at `aaf3297`, nine commits ahead of `origin/main`. The only checkout is the main worktree; all named local readiness/workflow branches have no commits absent from `main`. No push was made. The prior five-commit wording above is historical checkpoint context and is superseded by this section.

**Current production boundary:** the authenticated legacy `system_health` canary remains verified read-only (HTTP 200, platform owner/Enterprise, 49 tools); production discovery still advertises the legacy `2025-03-26` protocol, and a direct modern `2026-07-28` request still returned HTTP 400. Public health remains HTTP 207 with CAS storage not configured as the only degraded service observed. This does not prove production activation, writes, quota mutations, wrong-tenant denial, modern deployment, or CAS durability.

## Dashboard catalog truthfulness — 2026-10-24 23:02 UTC

The authenticated dashboard previously substituted a remembered `54` skill count and `5` tiers whenever its live registry read returned an empty array. That could present a populated catalog during a registry failure. `src/lib/catalog-summary.ts` now derives the count and distinct tier count from the completed registry read and reports an explicit empty state when no definitions are available. Two regression tests cover the empty and populated cases. TypeScript, changed-file ESLint, the focused tests, and the local production build (116/116 routes) passed. No database or production setting changed.

The marketplace copy was also tightened to remove an unverified “world's first” claim and the broader “Free forever” label. The page now describes an open registry and the ordinary-access tier using language that matches the live entitlement model.

The documentation hub and MCP/getting-started pages no longer advertise a fixed eight-tool surface or an unverified “14+ AI tools” compatibility count. They now refer to the live MCP inventory and MCP-compatible clients. The MCP architecture text also distinguishes local protocol support from what a deployed environment has actually advertised.

The SDS reference page now matches the generated validation rules: failure modes and validation scenarios are minimum documented counts, output templates are structural, and semantic/model review is not implied by static checks.

## Public production route sweep — 2026-10-24 23:13 UTC

Read-only GET checks covered the homepage, marketplace, both legacy marketplace skill paths, canonical skill detail, connectors, pricing, documentation pages, changelog, support, contact, start, privacy, terms, community, and the public skills/connectors/MCP APIs. All returned HTTP 200 except the two legacy skill paths, which returned the expected HTTP 307 redirect to `/skills/agentic-orchestrator`; the canonical route returned HTTP 200. `/api/health` returned HTTP 207 because CAS remains degraded. This sweep did not authenticate, activate a skill, mutate quota, or test tenant isolation.

## Cross-project verification — 2026-10-24 23:15 UTC

On the exact current local `main` commit `c0ea1bc`, repository-wide ESLint passed, TypeScript passed, the local production build generated all 116 routes, registry integrity matched 54 skills, the 65-file registry mirror matched, SDS generated artifacts were in sync, SDS spec lint passed with zero errors and warnings, documentation propagation passed, and `git diff --check` passed. The SDS checker refreshed generated timestamps only; those timestamp-only changes were restored and not committed.

## Prior verified checkpoint — 2026-10-24 09:48 UTC (superseded by the final follow-up below)

**Main and worktrees:** At the start of this checkpoint, `main` was at `89be6d7`, two local commits ahead of `origin/main`. All five named `codex/*` branches have zero commits absent from `main`. The two managed worktrees were archived with recoverable snapshots; `git worktree list` contains only the main checkout. Their current implementation and test files are already on `main`; the remaining differences are stale or regressive. No valid worktree-only implementation was missing from `main`.

**Production link correction:** the earlier body-string check reported a false 404 because Next.js includes a hidden not-found boundary in streamed page payloads. Fresh production checks returned HTTP 307 from /marketplace/skills/agentic_orchestrator to /skills/agentic-orchestrator. In an authenticated browser session, the canonical page rendered the Agentic Orchestrator heading, full specification, and MCP actions. The earlier “content-level 404” classification is withdrawn. The authenticated production changelog page currently displays “No changelog entries have been published yet.” The exact localhost tooltip event and its stored target were not reproduced, so that specific local click-through remains unverified.

**Production service state, rechecked 2026-10-24 09:40 UTC:** public `/api/mcp` returned HTTP 200 with `stateless-streamable-http`, 49 tools, and 54 advertised skills; `/api/skills` returned HTTP 200 with 52 anonymous metadata rows. An authenticated admin `/api/health` response returned HTTP 207: database connected, registry available, catalog available, `skillCount=54`, `skillsInRegistry=54`, CAS `not_configured`, and `mcpRuntime=unavailable` (`mcpEndpointReachability=unavailable`). This confirms the degraded MCP-runtime banner is current while the public MCP route is reachable; it does not prove authenticated MCP execution because the configured runtime endpoint failed before the tool call. The Vercel environment-settings page redirected to login, so the deployed endpoint value could not be inspected.

**Agent execution control, local implementation:** pause and termination now poll durable execution status every two seconds and pass an abort signal to the active Anthropic provider request. A control-state read failure aborts the request fail-closed. The existing 60-second provider timeout is preserved; cleanup does not wait indefinitely for a pending status read. API, MCP, and Workforce messages now describe response checkpoint reuse, possible partial provider charges, and control observation latency. Provider-token streaming remains unimplemented, and no real provider call or full Inngest worker integration was run in this checkpoint.

**MCP health diagnostics, local implementation:** the admin health response now carries a safe reason code separating missing/invalid configuration, endpoint failure, Streamable HTTP mismatch, unavailable session, protocol-handshake failure, authentication failure, and tool-execution failure. The banner maps those codes to actionable copy. Public health responses do not include the admin-only failure reason. This diagnoses but does not repair the deployed `MCP_SERVER_URL` configuration.

**Local verification:** the agent execution suites passed **42/42**. `npm run test:health` passed **22/22** using the repository's loopback database wrapper. `npm run build:local` compiled successfully and generated **116/116** pages/routes. `npx tsc --noEmit`, changed-file ESLint, and `git diff --check` passed. An initial direct route-test invocation inherited an unreachable Neon `DATABASE_URL` and made only a health read; the wrapper rerun used loopback Postgres. No migration or row write occurred, no model provider was called, and no production setting or deployment changed.

## Executive assessment

**Repository checkpoint — 2026-10-24 09:07 UTC:** commit `c4d39ab` was pushed to `origin/main`. It adds the missing Agent Passports link to the admin navigation and a regression test for the link and duplicate route targets. The local production build completed; TypeScript passed; static page generation completed **116/116**; the focused navigation tests passed **2/2**; and ESLint passed for the changed files.

**Worktree reconciliation:** all five named local `codex/*` branches have zero commits absent from `main`. The two attached detached worktrees are behind `main` and contain no unique commits. Most readiness-worktree edits are byte-for-byte already present on `main`; the remaining differences would restore an older Next.js build-root configuration, weaken CAS health-log sanitization, or downgrade the platform lockfile's `fast-uri` from 3.1.9 to 3.1.8. The other worktree contains older dependency ranges that would undo pinned versions and remove the CLI welcome-message regression test from its test command. Those stale/regressive copies were not applied. The worktree-only `audit-body-parser.json` is an audit artifact, not an implementation change, and was not added.

**Latest evidence update — 2026-10-24 08:54 UTC:** local `main` was pushed to `origin/main` at `01e758f`. Fresh public production checks returned HTTP **307** from both tested legacy marketplace URLs to `/skills/agentic-orchestrator`; the canonical page returned **200**. This verifies the redirect behavior is live, though the exact Vercel deployment SHA was not retrieved. `/api/mcp` returned **200** with stateless Streamable HTTP and 49 tools. `/api/health` returned **207 degraded** with `casStorage=not_configured` as its only public degraded service; the anonymous payload does not expose admin MCP probe results.

The MCP Streamable HTTP workflow transport is already implemented on `main`; it is not an outstanding migration. This continuation passed local MCP/SDK checks **36/36**, workflow checks **49/49**, the full platform suite **884/884 passed with 7 skipped**, CLI tests **29/29** and build, and runtime tests **68/68**, build, registry integrity, and a **65/65** file mirror check. These local results do not prove authenticated production execution, owner isolation in production, or hosted-provider behavior.

The release is not fully green. CAS storage remains unconfigured in production; no authenticated production MCP call, wrong-tenant denial, signed-in banner, Stripe provider round trip, or complete page/API state audit is verified. The current user-scoped `SKILLOS_INTEGRATION_DATABASE_URL` points to loopback, while repo-loaded database URLs are Neon but their identity was not matched to the designated temporary database during this checkpoint; no hosted test was attempted. `localhost:3000` was unavailable, so the attached banner could not be reproduced. The source does not contain the screenshot's exact “MCP runtime need attention” copy; this is not evidence that the reported UI state is currently fixed.

## Evidence and scope

- **Directly verified:** public production probes and an authenticated browser render at 2026-10-24 09:22 UTC; `main` and `origin/main` at `315e5be` before this report correction; worktree diffs against `main`; the local production build and focused admin-navigation checks at 09:07; and the platform, SDK, workflow, CLI, and runtime checks recorded below. The current integration URL target was classified without printing credentials; no hosted database test was run.
- **Builder-reported:** temporary Neon is the production-like database until the original Neon quota resets; credentials have been rotated; if users arrive before cutover, keep the temporary database as the active source and plan a deliberate transfer and cutover.
- **Historical evidence:** the durable-governance Neon E2E, dependency audits, builds, and other feature checks described below were run at earlier checkpoints and are not all rerun by this continuation. See the linked audit history for dates and boundaries.
- **Not established:** authenticated production MCP behavior, tenant isolation in production, the signed-in health banner, production entitlement state, exact Vercel deployment SHA, provider-side checkout/refund delivery, or complete product coverage. The specific legacy redirects are live and verified.

## Decisions and approvals recorded

1. The builder designates temporary Neon as the active primary database for incoming users until the planned transfer to the original Neon after quota reset. The builder reports roughly six days remain; that timing is not independently verified. Cut over only after a deliberate data reconciliation, backup, and rollback plan.
2. Do not call an empty database-backed list healthy or populate release history with invented records. The current temporary database has skill rows, but no changelog entries or update events; a truthful empty changelog is preferable to fabricated history.
3. The builder approved applying the pending migrations to temporary Neon, including the trustee-possession state transition, and approved hardening kill-switch voting to require unique, cryptographically verified votes from eligible registered trustees. The recorded database state now has 32/32 migrations applied. No migration was run during this continuation.
4. Workflow MCP already uses Streamable HTTP with short-lived, server-created, workflow-owner-scoped authorization. Keep production authenticated tool calls and tenant-isolation checks as release gates.
5. Keep all project changes on `main`, as requested. Code-only release commits may be pushed after the relevant verification; production data and environment changes remain separate controlled actions. Commits `64f6efd` and `01e758f` were pushed on 2026-10-24; no production database or environment setting changed.
6. The builder reports rotating the temporary-Neon credential. The secret was not requested, displayed, or written into this report. Temporary-Neon workflow E2E succeeded with the rotated configuration.

## Work completed or verified

### MCP, workflows, and SDK

- The workflow executor uses the Streamable HTTP transport against the platform MCP route. The source rejects unexpected origin/path/query/fragment and redirects, and mints short-lived authorization per request with user, organization, workflow, run, scope, and allowed-skill claims.
- The MCP route verifies token signature and claims, rechecks active run/workflow ownership and readiness, account status, organization membership, and skill allowlist. Workflow tokens are limited to the `activate_skill` tool. Invalid workflow tokens do not fall through to broader OAuth handling.
- Local route/client regression tests exercise authenticated Streamable HTTP tool calls, workflow ownership, and disallowed tools/skills. They do not prove production authentication or tenant isolation.
- SDK workflow execution now checks ownership, execution flags, readiness, and approval before enqueueing, and reports queue failures instead of claiming success.
- A temporary-Neon workflow-graph E2E passed **1/1** and verified its test rows were cleaned up. The durable-governance E2E passed **1/1** at the 2026-10-23 checkpoint; it was not rerun in this continuation.

### Database and governance

Latest recorded read-only temporary-Neon snapshot: **54 skills; 0 connectors; 5 workflow templates; 1 workflow; 0 update events; 0 changelog entries; 3 trustees; 9 kill-switch orders**. All **32 migrations** were applied. The snapshot is not empty; the empty changelog is specifically due to no persisted changelog entries.

Trustee state: **0 active, 2 pending verification, 1 revoked**. Kill-switch state: **5 active, 4 deactivated**. One active order targets `CAPABILITY billing.*`; four active orders target `AGENT agent-seat-e2e-a`, for which no matching `AgentSeat` row was found. The authorization helpers deny the matching capability/agent checks. This does not establish that the direct billing checkout API itself is blocked. These existing control rows were not altered; trustee proof-of-possession and an authorized review of the active orders remain necessary before declaring these paths operational.

The governance implementation requires unique active trustees and verifies signatures against registered keys for activation and deactivation. The migration intentionally moved the former active trustee to pending proof-of-possession. This is a fail-closed security state, not a reason to mark quorum-based control as operational.

### UI, changelog, and claim accuracy

- Local marketplace update-link resolution now handles persisted skill references, IDs, slug aliases, connectors, workflows, removed items, and changelog detail links. Regression tests cover the link mappings. The fix is local and has not reached production.
- The login page no longer states a hard-coded “10 activations/day”; it links to current plan details. CLI welcome text reads the package version and no longer claims a fixed skill count or universal availability. MCP descriptions and Live/User Guide assistant fallbacks no longer claim a fixed catalog size, universal free access, or that every skill can be copied without requirements; offline responses now say when live access cannot be checked.
- Earlier in this session, Getting Started skill/connector examples were moved to live `/api/skills` and `/api/connectors` data with loading/error/empty/retry states. The CLI validator replaced a canned success transcript with structural checks that explicitly do not certify model behavior or injection resistance.
- The changelog popup's “New Skill” entries are assembled from current database-backed catalog records. Changelog entries and update events are separate persisted data; both tables currently contain zero rows. No release history was synthesized.

### Security, billing, docs, and operations

- Agent Passport IP constraints evaluate IPv4/IPv6 CIDRs and delegated-range containment; invalid time windows/timezones deny access, and untrusted forwarded IP headers are not used outside Vercel. The code is included in local `main` at `d37a755`.
- Request-body and schema limits were added to high-risk routes, runtime skill chaining has a bound, and affected parser dependencies were patched. The prior dependency audits reported zero advisories for platform, CLI, and runtime after remediation. See [Zod GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) and [body-parser GHSA-27r3-jxmh-p828](https://github.com/expressjs/body-parser/security/advisories/GHSA-27r3-jxmh-p828).
- Billing/refund, invoice persistence, webhook idempotency, subscription state, credential handling, governance persistence, OpenAPI accuracy, community aggregates, and SDK authorization fixes are recorded in the detailed release audit. Their provider and production boundaries remain as recorded there; local UI/API presence alone is not provider verification.
- Prior platform production build generated 116 pages/routes. Runtime build/tests and clean registry mirror checks passed at their recorded checkpoints. Those earlier results are not a substitute for fresh production checks.
- A prior session note reports `b38d3ac` was pushed and marked Ready on Vercel; the exact currently deployed commit was not independently confirmed in this continuation. Founder subscription controls were reported implemented as `97dbc8b`, but authenticated entitlement and protected-feature behavior remain unverified.

## Verification in this continuation

| Surface | Command or probe | Result | Boundary |
|---|---|---|---|
| Platform | `npm run test:all` in the isolated dependency-equipped worktree | Exit 0; SDK suite reported 32/32 | Local suite using the repository's local-database wrapper; not a production test |
| Platform | ESLint on login, MCP route, assistants, and assistant tests | Passed | Changed files only |
| Platform | `npx tsc --noEmit` | Passed | Isolated verification worktree |
| Platform | `npm run build:local` | Passed; 116/116 static pages generated; route manifest includes the legacy marketplace detail route | Isolated worktree. Build warned that dynamic CAS filesystem access traces the whole project and that `MCP_SERVER_URL`, Auth.js signing secret, and `OPENAI_API_KEY` were unset. No Neon migration or production deployment |
| CLI | `npm test` | 29/29 passed (5 DCS + 24 CLI) | Local tests; includes runtime-backed MCP client tests |
| CLI | `npm run build` | Passed | Does not test production service credentials |
| Temporary Neon | Workflow graph E2E | 1/1 passed; cleanup assertions passed | Temporary Neon only; existing control rows preserved |
| Production health | `GET /api/health` | HTTP 207 `degraded`; CAS unavailable, database and skill catalog operational; public payload has no MCP-runtime field | Anonymous public probe at 2026-10-23 23:27:11 UTC |
| Production MCP | `GET /api/mcp` | HTTP 200; 49 tools and 54 advertised skills | Public discovery metadata only; no authenticated call |
| Production changelog | `GET /api/changelog?page=1&limit=10` | HTTP 200; 0 entries | Read-only; matches temporary-Neon state |
| Production legacy detail | `/marketplace/skills/agentic_orchestrator` | HTTP 200 but page renders `404 · Not found` | Confirms a content-level 404 despite success status |
| Repository | `git diff --check` | Passed | Excludes unrelated generated `platform/next-env.d.ts` |

An initial attempt to run platform tests from the main checkout failed because that checkout has no installed `tsx` dependency. It is a setup failure, not a product test result. The full suite was rerun in the isolated worktree with dependencies and completed successfully.

## Open findings and release gates

1. **Health banner / runtime:** an authenticated production admin health response confirms `mcpRuntime=unavailable` and CAS `not_configured`; public MCP discovery still responds. The exact MCP failure reason is unknown because Vercel settings redirected to login. Local health diagnostics now distinguish failure stages but have not been deployed. Do not conflate CAS degradation with MCP reachability.
2. **Marketplace detail 404:** the legacy URL fix is live: both tested aliases now return HTTP 307 to the canonical skill page, which returns 200. The authenticated tooltip event's persisted target and click-through content remain unverified.
3. **Real release data:** temporary Neon has no changelog or update-event rows. Do not invent them. Publish real release events through the operator flow and verify feed, read-state, and detail links end to end.
4. **Governance state:** no active verified trustees and five active kill-switch orders remain. Complete trustee proof-of-possession, have the accountable owner review each existing active order, then run positive and negative authorization checks. No order cleanup was performed.
5. **Production MCP authorization:** no authenticated production `tools/list` or tool call was verified; the admin health probe reports endpoint unavailability before authentication. No production cross-tenant denial test was run. Production settings were not changed.
6. **Provider and account verification:** Stripe/Paystack provider round trips, Founder entitlement in a fresh authenticated session, and a protected feature/API check are not verified in this continuation.
7. **Incomplete execution paths:** provider-token streaming remains unimplemented. Checkpoint/resume and in-flight abort control now exist locally, but no real provider call, full worker integration, or fresh temporary-Neon execution E2E was run in this checkpoint; partial provider charges remain possible when an aborted request has already been processed. Generic quorum proposals have no application action consumer. Conformance endpoints report unverified declarations and do not execute a trusted conformance suite.
8. **Requested project-wide audit:** exhaustive per-page/per-route state coverage (loading, empty, partial, error, retry, disabled, rate-limited, offline, expired session), mocks/placeholders, duplicated implementations, accessibility, security, API contracts, and failure behavior is incomplete. No global load, p50/p99, 10x/100x, or cost-per-user test was run. Do not claim the entire repository has been audited.
9. **Build/runtime configuration:** the local build completed while `MCP_SERVER_URL`, Auth.js signing secret, and `OPENAI_API_KEY` were absent, so those execution paths are not proven by the build. Turbopack also warned that dynamic filesystem resolution in CAS storage causes the whole project, including public assets/source, to be traced into server output. Measure/fix that deployment-size risk before scale claims.
10. **Catalog expansion:** no broad new-skill expansion across tiers was performed in this continuation. Existing rows and packaged artifacts must remain aligned with subscription entitlements and activation tests before claiming coverage.
11. **Database cutover:** original Neon quota reset and a transfer/cutover are pending. Keep temporary Neon as the active source until row/content reconciliation, credential handling, rollback, and a user-visible cutover check are written and executed.

## Next actions, in priority order

1. After Vercel access is restored, inspect production `MCP_SERVER_URL` and `NEXT_PUBLIC_URL` metadata without revealing values; verify they resolve to the same trusted origin and `/api/mcp`, then run authenticated `system_health` and cross-tenant denial checks before any setting change.
2. Diagnose production CAS with provider-side safe logs and settings, then verify object write/read/digest behavior and compare signed-in versus anonymous health. Do not conflate CAS degradation with MCP reachability.
3. In Vercel's deployment view, confirm the deployed SHA and rollback target; production currently has not received local commits `5bac638` or `89be6d7`.
4. Confirm the exact temporary Neon project before any hosted test; the current user-scoped integration URL points to loopback. Preserve existing trustee and kill-switch rows unless the accountable owner explicitly approves a disposition.
5. Continue the route/page evidence matrix across data source, auth/entitlement, loading/empty/error/retry/success states, providers, accessibility, mocks/duplicates, plus Stripe test-mode and measured load/cost checks.

## Follow-up — CAS and health-banner diagnosis (2026-10-24)

- In current source, `probeCasCloudStorageHealth()` returns `not_configured` for the null adapter and `unavailable` when a configured adapter's health request fails. The production probe returned `unavailable`. **Inference, conditional on production running matching code:** a cloud adapter is selected, but its bounded `ListObjectsV2` health request fails. The exact cause (credentials, bucket scope, endpoint, permissions, provider response, or network timeout) is not available from the public response; provider logs/settings were not inspected.
- The CAS probe uses `ListObjectsV2` with `max-keys=1` and the configured CAS prefix. As of 2026-10-24, Cloudflare documents its bucket-scoped Object Read & Write token as including read, write, and list; Amazon S3 requires `s3:ListBucket` for `ListObjectsV2`. Therefore R2 permission type alone is not enough to diagnose this failure, and an S3 policy missing `ListBucket` is one possible cause. [Cloudflare R2 token permissions](https://developers.cloudflare.com/r2/api/tokens/) · [Amazon S3 ListObjectsV2 permissions](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html).
- Current source only adds the MCP health probe to authenticated admin responses. Public health has no MCP result. The banner maps CAS and MCP to different labels. The reported screenshot is from `localhost`; its exact “MCP runtime need attention” copy does not occur in the current `platform/src` source. **Inference:** the screenshot may be from a stale local build or an authenticated admin-only MCP probe; public health cannot distinguish those cases. The banner remains unverified for the signed-in production account.
- The shared checkout had an uncommitted `platform/next.config.ts` change that set different Turbopack and output-tracing roots. Next warned that the two roots must match and ignored the Turbopack setting. The roots were aligned in `5aeab0a` (`fix(next): align bundler and tracing roots`), using a platform root outside production and the monorepo workspace root in production. An isolated production build with the aligned config exited 0 and listed the legacy marketplace route; no production deploy was made. This corrects the config mismatch, not the separate dynamic CAS filesystem-tracing warning seen in the earlier build.
- At this historical checkpoint, `platform/AGENTS.md` and `platform/next-env.d.ts` were local/generated changes and the audit/copy/Next config commits were not pushed. This was superseded at 08:54 UTC: only the two legacy-route/audit commits were pushed; other changes and environment settings were not deployed by that push.

## Follow-up — safe CAS diagnostics and current-checkout verification (2026-10-24)

- Commit `62d4e5b` (`fix(health): log safe CAS probe failure details`) adds CAS probe metadata for the adapter, operation, fixed error class, and numeric HTTP status when available. It deliberately omits provider response bodies, exception messages, and raw exception names. This improves the evidence available in function logs; it does **not** diagnose or resolve the live provider failure by itself.
- Verification for this commit: focused CAS health tests passed **4/4**; ESLint on the two changed files passed; `git diff --check` passed. A fresh `npx tsc --noEmit` from the main `platform` checkout **failed**. It reported missing declarations for MCP SDK and Inngest modules, missing S3 client exports, and TypeScript errors in other files including project-intelligence refresh, marketplace/skills pages, auth callbacks, and Inngest functions. No diagnostic named either changed CAS file. This is a real current-checkout verification failure; the earlier typecheck pass was in an isolated dependency-equipped worktree and is not evidence that the current checkout typechecks. The earlier isolated build also predates the final fixed-error-class logging adjustment, so a build of the exact `62d4e5b` tree remains unverified.
- At this historical checkpoint, `main` was at `62d4e5b`, 17 commits ahead of `origin/main`, with the listed local configuration edits excluded. This history is superseded by the 08:54 UTC checkpoint: `main` and `origin/main` are now at `01e758f`; only the route and audit commits were pushed.
- Production evidence remains the dated read-only probe above; no authenticated MCP request, provider-side CAS inspection, database mutation, or deployment was made in this follow-up.

## Follow-up — readiness branch verification (2026-10-24)

- An earlier checkpoint created `codex/readiness-release`; this continuation followed the builder's direction to keep new work on `main`. Existing branch-only commits had already been reconciled before the route fix was pushed.
- `npm ci` restored missing declaration files in the local `node_modules` tree without changing the package manifest or lockfile. `npx tsc --noEmit` then passed. `npm audit fix` changed the transitive `fast-uri` lock entry from 3.1.8 to 3.1.9; the audit now reports **0 vulnerabilities**. The direct source changes are `7353e8d` (Turbopack no longer traces the full project for the CAS runtime path) and `6061a9f` (the transitive dependency patch).
- Local verification on the readiness branch: `npm run test:all` completed with **864 passed, 0 failed, 5 skipped**, then the SDK suite completed **32/32 passed**. These tests used the repository's loopback Docker database; the full suite ran just before the behavior-neutral CAS bundler annotation. After that annotation, CAS storage/cloud tests passed **17/17**, TypeScript passed, and changed-file ESLint passed. The MCP Streamable HTTP route/client tests passed **4/4**, billing portal passed **11/11**, and agent execution control passed **12/12**.
- `npm run build:local` completed successfully and generated **116/116** routes. The prior whole-project filesystem tracing warning disappeared after the CAS path annotation. This was a local build on the shared working tree, which still had an uncommitted `platform/next.config.ts` edit; the build did not publish or deploy that edit.
- Read-only `npx prisma migrate status` found **32 migrations and an up-to-date schema** on the current Neon configuration. The user-authorized temporary-Neon workflow graph E2E passed **1/1** and its cleanup assertions passed. The environment is treated as the builder-designated temporary Neon database; I did not compare its project identifier against the quota-limited original database. No migration was needed or applied in this continuation.
- The code-only copy/access corrections in `2f4716c` changed CLI and assistant wording and removed fixed or universal availability claims; they did not delete skill activation, marketplace, or assistant execution routes. Going forward, preserve the requested feature scope and implement unfinished behavior rather than deleting it. Keep public claims evidence-backed while a promised capability is incomplete. The requested accountability product direction for agents, models, robotics, and software operators/stakeholders is recorded as an open product workstream, not as an implemented capability.
- Fresh anonymous production health at **2026-10-24 00:31:10 UTC** still returned HTTP 207 `degraded`, with `casStorage="unavailable"` and `degradedServices=["cas-storage"]`; database, registry, and public skill catalog were available. The source shows that the cloud CAS health probe performs one bounded S3-compatible `ListObjectsV2` request. This confirms an unresolved CAS production failure but does not identify whether the cause is provider availability, endpoint configuration, credentials, permissions, or timeout. No current authenticated MCP health/tool call, provider-side CAS diagnosis, or production deploy was performed. CAS must be checked separately from MCP before the degraded banner can be closed.

## STATE_SNAPSHOT

- **Objective:** make SkillOS pages and services truthful, data-backed, secure, testable, and operational across local, temporary Neon, and production.
- **Stage:** build/verify; production operates with a known CAS degradation.
- **Decisions:** temporary Neon is production-like until quota reset; preserve it if users arrive; no fabricated changelog data; Streamable HTTP workflow auth remains owner-scoped; production settings/deploy remain a separate release gate.
- **Assumptions:** builder's credential rotation is accepted as reported; current temporary-Neon connection and E2E success show that the rotated configuration is usable. Original Neon reset timing remains unknown.
- **Repository:** local `main` and `codex/readiness-release` both point to `b92eb2d`, 24 commits ahead of `origin/main`. Billing commits `62fa3c6` and `3d629dc` are included. Typecheck, full local tests, targeted MCP/billing/agent/CAS tests, audit, and local build passed as recorded below. `platform/AGENTS.md`, `platform/next.config.ts`, and `platform/scripts/with-local-database.ps1` remain modified and uncommitted; they were preserved. No push or deployment occurred.
- **Production:** fresh public health at 2026-10-24 00:31:10 UTC returned HTTP 207 degraded (CAS unavailable); public MCP metadata HTTP 200; changelog has 0 entries; legacy skill detail path renders a not-found page with HTTP 200; authenticated banner/tool execution unverified.
- **Temporary Neon:** 32 migrations; 54 skills; 0 connectors; 5 workflow templates; 1 workflow; 0 changelog entries/events; 0 active trustees; 5 active kill-switch orders; workflow graph E2E 1/1 passed with cleanup.
- **Next 3 actions:** inspect production CAS provider logs and configuration for the `ListObjectsV2` health failure without exposing credentials; verify the signed-in production health banner and run authenticated MCP plus wrong-tenant denial checks against the deployed commit; continue the page/route audit from invoice, agent execution, changelog, and legacy marketplace detail flows, recording each surface and its real data source.
- **Date:** 2026-10-24 Africa/Nairobi.

## Follow-up — billing completion and live production recheck (2026-10-24)

**Status:** DRAFT — this is a verified implementation checkpoint, not a production release sign-off.

### Changes completed on `codex/readiness-release`

- Replaced the fixed values in `/api/billing/portal/settings` with account data and the persisted `UserSettings.alertQuotas` preference. `PATCH` now accepts only the supported boolean, rejects unsupported fields, requires an account email before opting in, and returns a storage error instead of claiming an unconfirmed save. No schema migration was needed.
- Added the notification control to the subscription page with loading, error, retry, saving, and saved states. The existing quota warning now dispatches once after the successful transaction that first crosses the at-least-80% threshold. For pooled team quotas, the member whose activation crosses the threshold receives the email. Disabling the stored preference suppresses it. Email provider acceptance and final mailbox delivery remain unverified; a notification failure does not roll back a committed activation.
- Connected the existing owner-scoped PDF and text invoice handlers to a paginated invoice list. The list has loading, empty, error/retry, and load-more states. Invoice pagination now rejects malformed, unsafe, or out-of-range values. The previous `downloadUrl` remains a text link for compatibility; `downloadFormats` exposes both PDF and text. The older billing portal response also includes both formats.
- Added focused regression coverage for quota threshold policy, strict preference validation, and unauthorized settings access. Added an opt-in Neon integration test that creates and deletes its uniquely named disposable user and settings row.

### Verification performed

| Surface | Check | Result | Boundary |
|---|---|---|---|
| Focused policy/preferences/API tests | Node test runner | **8 passed, 0 failed** | Includes unauthenticated route checks and pure validation/threshold cases |
| Billing persistence | `npm run test:billing:postgres` | **2 passed, 0 failed** | Disposable loopback Postgres, not Neon; refund idempotency and Stripe invoice ownership/status |
| Full platform suite | `npm run test:all` | **872 passed, 0 failed, 5 skipped** | Local Docker Postgres; skipped cases are opt-in external/service integrations |
| SDK | SDK suite invoked by `test:all` | **32 passed, 0 failed** | Local test environment |
| TypeScript | `npx tsc --noEmit` | Passed | Exact post-change source tree |
| ESLint | Changed platform source and tests | Passed | Changed files only |
| Production build | `npm run build:local` | Passed; **116/116** routes generated | Local build; no deployment |
| Temporary Neon | Quota preference integration test | **1 passed, 0 failed** | Toggle persistence verified; disposable account/settings rows were deleted; no migration |
| Temporary Neon | Workflow graph E2E after credential rotation | **1 passed, 0 failed** | Existing graph test cleanup assertions passed |
| Temporary Neon | `npx prisma migrate status` | **32 migrations, schema up to date** | Read-only; no migration applied |
| Production health | Anonymous `GET /api/health` at **2026-10-24 00:31:10 UTC** | HTTP **207**, `degradedServices=[cas-storage]`; DB connected, registry and public skill catalog available, CAS unavailable | Public probe only; not authenticated/admin health |
| Production marketplace detail | Legacy agentic-orchestrator URL | HTTP **200**, response renders the not-found page | Still an unresolved content-level 404 |
| Local app server | `http://localhost:3000/api/health` | Connection refused | The screenshot's local page could not be reproduced in this running environment |

### What the live health result says about the banner

The newest public production probe identifies **CAS storage** as the degraded service; it does not report an MCP failure. Current source maps `cas-storage` and MCP runtime failures to different labels. The screenshot's exact text, “MCP runtime need attention,” does not occur in the current `src` source. **Inference:** that screenshot may be from an older local bundle, or from a signed-in admin response that includes a separate MCP probe. Because the local server was unavailable and no authenticated production session was used, the exact banner shown to the builder remains unverified. The production CAS outage itself is confirmed by the public health response and remains unresolved. The CAS health check uses a bounded `ListObjectsV2` bucket-list request; insufficient list permission is one possible cause, but production provider logs are needed to distinguish it from other causes.

The Vercel CLI and linked-project metadata are unavailable in this workspace, so production function logs and storage-provider settings could not be inspected. The public status cannot distinguish bucket permissions, rotated/expired provider credentials, endpoint configuration, provider response, or timeout. No production secret was read or changed. MCP authenticated tool execution and tenant-denial behavior remain unverified in production.

### Updated release state

- The temporary Neon credential rotation is operational for the guarded tests above. The temporary database remains the designated production-like database by the builder's instruction. The current read-only status reports all 32 migrations applied, so there was no pending migration to run in this continuation.
- This batch is committed on `codex/readiness-release` and was fast-forwarded into local `main`; neither branch has been pushed or deployed, and production was not changed. The original quota-limited database was not contacted or modified.
- This batch closes the previously identified static billing-settings endpoint and missing invoice-list/PDF-download UI. It does **not** close the broad audit of all pages/routes, the CAS provider incident, the live legacy-link 404, authenticated production MCP verification, trustee proof-of-possession/active kill-switch review, provider billing round-trips, or account entitlement verification.
- A source-to-UI scan of payment-method handling found a deliberate provider boundary rather than a mock success: SkillOS does not store or expose card credentials, and recurring Paystack management hands owners to Paystack's hosted page. No frontend call to `/api/billing/portal/payment-methods` was found; the subscription UI uses the Stripe portal or Paystack manage flow directly. Corrected the billing portal route comment so it describes provider-management actions instead of claiming it returns payment methods. Provider-side changes remain unverified.

### Next actions

1. Inspect Vercel production function logs for the safe CAS probe fields (`adapter`, `operation`, fixed error class, and numeric HTTP status); compare them with the storage provider's bucket, endpoint, and list permission settings. Do not print or copy secret values.
2. Verify the authenticated production health payload and rendered banner in the builder's account, then perform an authenticated production MCP health tool call and an explicit wrong-tenant denial test only after the deployed code and owner-scoped configuration are confirmed.
3. Deploy the reviewed local changes only after the production CAS and release gates have named owners and rollback steps; then recheck the legacy detail link and billing UI against the actual deployed commit.
4. Continue the remaining route/page audit and record each finding with source, owner, test, and production evidence. The project-wide audit is not complete.

## Follow-up — execution checkpoints, production probes, and active database decision (2026-10-24)

**Status:** DRAFT — locally verified implementation checkpoint; not a production release sign-off.

### Implemented in this follow-up

- Agent execution now persists the provider response in the existing `AgentExecution.output` and `.metadata` fields before marking the run successful or acknowledging a requested pause. Conditional status transitions handle pause/termination races. A paused run with a valid checkpoint can resume from the saved response; a malformed checkpoint or an execution marked unsafe to retry is blocked with an actionable conflict instead of silently repeating provider work.
- The Inngest worker recognizes durable response checkpoints when recovering interrupted work. Run history now returns only allowlisted checkpoint metadata; the Workforce UI labels a saved-response resume accurately and disables unsafe retries.
- No schema change was required. The temporary-Neon integration test creates a uniquely named disposable user, seat, and execution, verifies pause/checkpoint/resume/finalization transitions, and asserts all fixture rows were deleted.
- **Limit:** the Neon test uses a deterministic stub response and exercises the checkpoint persistence/transition helper; it does not call the real model provider or the full Inngest worker. It therefore does not prove provider idempotency or end-to-end model execution. A provider result can still be lost in the narrow process-crash/database-failure window before its checkpoint commits; no exactly-once guarantee is claimed. Current provider execution remains non-streaming, and pause/terminate does not cancel an in-flight provider request.

### Verification performed

| Surface | Check | Result | Boundary |
|---|---|---|---|
| Agent checkpoint/control/lifecycle | Focused Node tests | **27 passed, 0 failed** | Local unit/route tests; not a production provider call |
| Platform | `npm run test:all` | **880 passed, 0 failed, 7 skipped** out of 887 | Repository's local Docker database; opt-in service integrations are skipped |
| SDK | Suite invoked by `test:all` | **32 passed, 0 failed** | Local test environment |
| TypeScript | `npx tsc --noEmit` | Passed | Changed source tree |
| ESLint | Changed source and tests | Passed | Changed files only; not a claim that the whole repository has no lint findings |
| Production build | `npm run build:local` | Passed; **116/116 routes** generated | Local build using the current `next.config.ts`; no deployment |
| Temporary Neon | Agent response checkpoint E2E | **1 passed, 0 failed** | Disposable fixture rows created and verified deleted; stub response, no provider call |
| Temporary Neon | `npx prisma migrate status` | **32 migrations found; schema up to date** | Read-only; no migration applied in this follow-up |
| Production health | Anonymous `GET /api/health` | HTTP **207** at `2026-10-24T08:07:39.768Z`; `degradedServices=[cas-storage]` | Public health only; CAS provider cause remains undiagnosed |
| Production MCP | GET metadata; POST initialize/tools/list/system_health | HTTP **200**; 49 tools, 54 registry artifacts, Streamable HTTP; health probe passed `SELECT 1`, artifact canary, and 54 entitlement metadata matches | `system_health` reported unauthenticated; no skill activation, provider call, workflow run, or tenant-isolation test |
| Production MCP auth boundary | Anonymous `activate_skill` request | HTTP **401** | Expected denial; does not prove a valid user key works |
| Production skill list | Anonymous `GET /api/skills` | HTTP **200**, 52 visible entries | Free-tier access filter; its count is not the same measure as all 54 loaded registry artifacts |
| Production changelog | `GET /api/changelog` | HTTP **200**, total **0** public entries | No release history was inserted; authenticated update-feed API returned 401 without a session |
| Production detail links | `/marketplace/agentic-orchestrator` and `/skills/agentic-orchestrator` | Legacy route HTTP **404**; canonical route HTTP **200** | Production remains on a deployment that has not received the local link correction |

### Active database and deployment decision

- The builder now designates temporary Neon as the primary database for incoming users. The builder reports the original Neon quota reset is about six days away; this timing was not checked with the provider. If users arrive before cutover, keep temporary Neon as the source of truth and use a planned backup, reconciliation, migration, validation, and rollback before changing databases.
- The local Neon configuration used by the E2E test was checked to target the same Neon project in `DATABASE_URL` and `DIRECT_URL`. All 32 migrations are applied. This follow-up made no migration or seed/catalog/changelog writes; only temporary disposable test fixtures were written and then removed.
- The workspace has no Vercel CLI or linked Vercel project metadata. The deployed Vercel `DATABASE_URL`, `MCP_SERVER_URL`, production commit, and release rollback configuration were not inspected or changed. The production domain may therefore still be connected to different settings or code than the locally tested workspace.
- Commits on the readiness branch: `e797bc5` (`fix(agents): checkpoint provider responses on pause`) and `048655d` (`chore(platform): align build tracing and local test runner`). The included local `next.config.ts` change passed the production build; the test-runner wrapper passed the full suite. These commits were fast-forwarded to local `main`; neither was pushed or deployed.

### Security note and remaining launch gates

- A diagnostic command inadvertently printed a local `SKILLOS_API_KEY` value to tool output. The value is not reproduced here and was not used for any production request. Its live/production scope was not verified. The builder later reported rotating credentials; it is not independently established whether that rotation revoked this exact SkillOS API key. Before an authenticated MCP probe, verify the old key is rejected and use a fresh key; never reuse the disclosed value.
- Before calling MCP end-to-end operational for users: verify Vercel points to the builder-designated temporary Neon and `/api/mcp`, use a fresh authenticated identity for read-only tool execution, and run a wrong-tenant denial check against the deployed commit. Confirm the signed-in health banner separately.
- Resolve production `casStorage=not_configured` through provider configuration or an explicit product decision that CAS is optional; do not treat MCP discovery as proof that CAS is healthy.
- Deploy the local commits only after the authenticated checks and rollback path are confirmed; then verify the update-card detail link and signed-in updates feed. Changelog remains honestly empty until a real reviewed release entry is published.
- Provider-side billing/checkout/refund behavior, fresh-session Founder entitlements, all page/route state combinations, remaining mocks/placeholders, duplicated paths, accessibility coverage, load limits, latency percentiles, and cost at 10x/100x are not fully audited. These are still substantial work, so the project-wide audit and launch readiness are not complete.

### Final state snapshot

- **Objective:** launch SkillOS with truthful status, scoped MCP authorization, real database-backed behavior, and a safe path to a later database transfer.
- **Stage:** local implementation verified; production remains partially degraded and not fully authenticated or release-verified.
- **Decisions:** temporary Neon is the active primary by builder instruction; do not point production MCP configuration at the endpoint or deploy this batch until authenticated production checks and rollback are confirmed; preserve the honest empty changelog.
- **Artifacts:** agent checkpoint implementation and build-configuration changes committed locally; report committed locally; production probes executed read-only; temporary Neon disposable E2E executed and cleaned up; no production deploy or persistent production data changes.
- **Next 3 actions:** (1) verify the exact previously exposed SkillOS API key is rejected, then use a fresh identity for a read-only authenticated MCP call; (2) inspect Vercel's deployed commit, database target, MCP settings, and rollback path, then deploy the local main commits and verify both legacy URLs return 307 to a canonical 200 page; (3) configure or formally classify production CAS storage, recheck the signed-in health banner, and continue the incomplete page/API/runtime audit.
- **Date:** 2026-10-24 Africa/Nairobi.

## Follow-up — legacy marketplace redirects and production probes (2026-10-24)

**Status:** DRAFT — implementation committed to local `main`; not pushed or deployed.
**Owner:** SkillOS builder (accountable); prepared by Codex.

### Implemented

- Added a `GET` Route Handler for the legacy one-segment `/marketplace/[skillSlug]` path. It resolves a database skill reference or registry slug to the canonical `/skills/...` page and returns an explicit HTTP 307. Unknown or malformed references go to `/skills`.
- Converted `/marketplace/skills/[skillId]` from a streamed page redirect to the same Route Handler behavior. Both historical URL forms now use one resolver, which caps references at 180 characters, checks the skill row and hyphen/underscore aliases, then falls back to the canonical registry.
- This corrects the old URL route in local code. The public deployment still serves the old 404 until this commit is deployed.

### Verification performed

| Surface | Check | Result | Boundary |
|---|---|---|---|
| Legacy skill resolver and update links | Focused Node tests | **11 passed, 0 failed** | Pure resolver/link tests; route response separately checked over HTTP |
| Platform suite | `npm run test:all` | **884 passed, 0 failed, 7 skipped** across 891 tests | Local Docker database; skipped tests are opt-in external integrations |
| SDK | Suite invoked by `test:all` | **32 passed, 0 failed** | Local test environment |
| TypeScript | `npx tsc --noEmit` | Passed after rebuilding Next route metadata | Current final source tree |
| ESLint | Changed route, resolver, and tests | Passed | Changed files only |
| Next production build | `npm run build:local` | Compiled and generated **116/116 routes**, including both legacy Route Handlers | Local build with the repository's loopback-only database wrapper |
| Built app HTTP smoke | `next start --port 3001` with database URLs set to `127.0.0.1:5434` | Root alias **307** to `/skills/agentic-orchestrator`; nested alias **307** to the same canonical route; unknown alias **307** to `/skills`; canonical skill page **200** | Built local server; no Neon or production writes |
| Diff hygiene | `git diff --check` | Passed | Staged implementation |

### Production read-only checks

- At `2026-10-24T08:29:07.216Z`, anonymous `GET /api/health` returned **207**. Database was connected; registry and skill catalog were available; `casStorage=not_configured` was the only listed degraded service.
- At `2026-10-24T08:30:52.274Z`, MCP `initialize`, `tools/list`, and `system_health` returned **200**. The server listed **49 tools**. `system_health` reported `SELECT 1` passed, **54** registry artifacts loaded, matching entitlement metadata for all 54, the artifact canary passed, and the connector catalog read succeeded. It also stated the caller was unauthenticated and that activation, external provider requests, workflows, and full conformance were not tested.
- An anonymous production `activate_skill` call returned **401 `AUTH_REQUIRED`**, which confirms the unauthenticated boundary only; it does not confirm that a valid identity succeeds or that cross-tenant denial works.
- Public `GET /api/skills` returned **52** visible entries and `GET /api/changelog` returned **0** entries. The skill count is the anonymous/free-tier view, not the total registry artifact count. No catalog or changelog records were inserted.
- At `2026-10-24T08:35:04Z`, `/marketplace/agentic-orchestrator` returned **404** and `/skills/agentic-orchestrator` returned **200**. This is expected until deployment includes `64f6efd`.
- At `2026-10-24T08:54:51Z`, after push, both `/marketplace/agentic-orchestrator` and `/marketplace/skills/agentic_orchestrator` returned **307** to `/skills/agentic-orchestrator`; the canonical page returned **200**. This supersedes the 08:35 result and verifies the redirect behavior is live. The exact Vercel SHA was not retrieved.
- At `2026-10-24T08:54:51Z`, `/api/mcp` returned **200**, `stateless-streamable-http`, and **49 tools**. `/api/health` returned **207 degraded** with database, registry, and skill catalog operational and `casStorage=not_configured` as the only public degradation. Its anonymous response does not contain the admin-only MCP probe result.
- No production settings, production records, temporary Neon records, or database migrations were changed in this continuation. The user-level integration URL currently resolves to loopback; repo-loaded URLs resolve to Neon but were not matched to the designated temporary project. No hosted test was attempted. The exact production MCP configuration, signed-in banner, and rollback deployment were not inspected.

### Git and release state — latest

- Commit `64f6efd` (`fix(marketplace): redirect legacy skill links`) and report update `01e758f` were pushed to `origin/main`.
- All ongoing project edits are on `main`; no separate work branch is being used for this continuation.
- Production redirect behavior is verified live, but the exact Vercel deployment SHA and rollback target are still unverified.

### Remaining release gates

1. In Vercel's production deployment view, confirm the deployed SHA is `01e758f` or later and record its rollback target; the public redirect behavior is already live.
2. With a new authenticated owner identity after the reported key rotation/revocation, call read-only MCP `system_health`, execute an owner-scoped workflow path, and verify a wrong-owner/tenant request is denied. Do not use the key reported for revocation.
3. Configure and verify CAS provider access (write, read, digest match, and missing-object behavior), then inspect the signed-in health banner; public health currently reports CAS as not configured.
4. Confirm the exact temporary Neon project with a credential-safe identity check. The integration variable currently points to loopback, so use only a separately confirmed temporary-Neon target for hosted E2E and migration-status checks.
5. Continue route-by-route UI/API states, Stripe test-mode provider flow, agent execution checkpoint/pause behavior, mocks/static claims, duplicate paths, accessibility, and measured load/cost work. This batch does not establish full release readiness.

### State snapshot

- **Objective:** release SkillOS with truthful public links, operational MCP authorization, and verified production health.
- **Stage:** legacy-link redirects are verified on the public production domain after push to `main`; production remains CAS-degraded and authenticated MCP is not verified end to end.
- **Decisions:** use explicit 307 Route Handler responses for old marketplace aliases; preserve the real empty changelog; do not infer authenticated readiness from public discovery or tool registration.
- **Artifacts:** commits `64f6efd` and `01e758f` pushed to `main`; platform 884/0/7, SDK 32/32, workflow 49/49, CLI 29/29, runtime 68/68; live redirect behavior verified; no production database or environment mutation.
- **Next 3 actions:** confirm Vercel SHA/rollback; run authenticated MCP owner/tenant canaries with a fresh identity; resolve CAS provider configuration and the signed-in health banner.
- **Date:** 2026-10-24 Africa/Nairobi.

## Final follow-up — production status banner and complete remaining-work audit (2026-10-24 10:00 UTC)

**Status:** DRAFT — evidence checkpoint, not a release sign-off.
**Owner:** SkillOS builder (accountable); prepared by Codex.

### Why the production banner still reports degraded services

- At **2026-10-24T09:57:05.407Z**, the authenticated admin `/api/health` response was HTTP **207** and `status=degraded`. Database, registry, and catalog were available (`skillCount=54`, `skillsInRegistry=54`); CAS was `not_configured`; the configured, session-authenticated MCP health probe was `unavailable`; and `degradedServices` contained `cas-storage` and `mcp-runtime`.
- This is not one contradictory MCP check and does not necessarily mean two different MCP servers. Public `GET /api/mcp` at about **09:53 UTC** returned HTTP **200** with `stateless-streamable-http` and 49 tools; initialize, `tools/list`, and a read-only `list_skills` call also succeeded. That proves the public gateway responds. The admin health probe separately uses the configured `MCP_SERVER_URL` and current admin session to reach the endpoint and execute authenticated `system_health`; the public read-only call does not prove that configured, authenticated request succeeds.
- Anonymous `/api/health` at **09:53:38Z** listed only `cas-storage`; the authenticated admin probe adds the private MCP runtime result. The banner is rendering the affected-service list returned by the health API. CAS is genuinely not configured, and the runtime probe is genuinely unavailable, so the banner is not a false positive.
- The deployed health payload omitted `mcpRuntimeFailureReason`, although current `main` source includes a safe failure-stage field. The exact Vercel deployment SHA and production environment value remain unverified, so I cannot distinguish a stale deployment from a configuration or response-path issue. Do not claim the runtime is restored from the public gateway check.
- **Production configuration/deploy:** no Vercel environment variable, deployment, or production database row was changed. The Vercel settings view requires sign-in; no credential or secret was requested or exposed.

### Current Git and worktree reconciliation

- `main` and `origin/main` are both at **`168df87f2ca1e100cf4ebd71287f67176329e997`** (`fix(health): report precise MCP failure stages`); the checkout was clean before this report update.
- Each of the five named `codex/*` branch heads has **zero commits absent from `main`**. There are no active Git worktrees. Two archived-worktree artifacts remain listed, but attempts to restore them reported missing snapshots; there is no evidence of unique worktree commits missing from `main`.
- This follow-up updates the audit document only. It does not alter application code, database rows, production settings, or deployment state.

### Audit coverage and remaining gaps

| Area | What is verified or implemented | What remains unverified or incomplete |
|---|---|---|
| MCP gateway and workflow transport | Streamable HTTP is implemented on `main`; production public gateway, initialization, tool listing, and an anonymous read-only tool call responded successfully. Local workflow/MCP/SDK tests and a temporary-Neon workflow graph test are recorded earlier in this report. | Valid authenticated production tool execution, workflow owner authorization, wrong-tenant denial, and end-to-end workflow execution through the deployed configuration. The admin health runtime probe remains unavailable. |
| Health, CAS, and operations | Health separates public checks from admin-only runtime probing; current source reports failure-stage reason codes. Public health identified CAS as not configured. | Inspect the deployed commit and safe MCP failure reason; configure and verify durable CAS with write/read/digest/missing-object checks; confirm signed-in banner and rollback target. No production settings were changed. |
| Database and governance | Earlier recorded read-only Neon migration checks reported **32/32 migrations applied**. Builder designated temporary Neon as production-like. The earlier recorded snapshot contained skills, workflow data, and governance rows; no changelog/update-event rows were present. | The currently active hosted database target is not proven identical across every app/test configuration. Historical row snapshots are dated and inconsistent across checkpoints, so they are not a current inventory. No row-by-row before/after database ledger was produced. Trustee proof-of-possession remains incomplete; the recorded state had no active verified trustee and active kill-switch orders needing owner review. |
| Workflows, SDK, and agents | SDK authorization/readiness checks, owner-scoped workflow token design, workflow graph persistence, execution checkpoints, pause/termination controls, and local regression tests are recorded as implemented on `main`. | No production owner/tenant canary or full deployed Inngest/provider run. Agent execution remains non-streaming; pause/terminate does not guarantee cancellation of an in-flight provider request; a provider response can be lost before checkpoint persistence if the process/database fails in that window. |
| Billing and invoices | Invoice PDF/text generation and owner-scoped invoice route exist. The payment-method API deliberately avoids storing/exposing card credentials and hands recurring Paystack owners to the provider. Subscription UI uses Stripe's portal and Paystack's management route. | No real provider round-trip, webhook-to-entitlement verification, fresh-session Founder entitlement check, or protected-feature/API confirmation. `/api/billing/portal/payment-methods` has no discovered UI caller and lacks a focused route test in the searched billing path; determine whether to wire it or remove it only after a UI/product decision. |
| Marketplace, changelog, and updates | Production legacy marketplace URLs were observed returning 307 to canonical skill pages, which return 200. Catalog/registry health reported 54 loaded skills; the anonymous catalog returned 52 visible entries. Empty changelog data is consistent with no persisted entries, not a health success claim. | No real changelog/update event exists to exercise the selected “View details” item end to end. Feed/read-state/detail behavior needs a real reviewed event and authenticated tests; do not fabricate release history. Exact tooltip event from localhost was not reproduced. |
| Security and Agent Passport | CIDR/time constraint enforcement and cryptographic trustee-vote hardening are recorded in `main` with regression tests. | Verify the production deployment and perform positive/negative authorization tests. Complete trustee proof-of-possession and review existing kill-switch orders; an active order targeting a missing agent-seat row does not prove direct billing APIs are blocked. |
| UI/UX, CLI, runtime, and SDK | Earlier targeted UI/data-driven fixes and local CLI/runtime/SDK test/build results are recorded with their commands and boundaries. | This is not a complete page-by-page or route-by-route audit. Loading/empty/error/partial/rate-limit/session states, accessibility, all mocks/static claims, duplicate paths, and cross-package production parity remain incompletely surveyed. |
| Scale, cost, and release operations | No scale-readiness claim is made. | No measured load test, p50/p99 latency baseline, cost/quota model at 10x/100x, production rollback rehearsal, or complete on-call runbook is verified. |

### Temporary database changes: what can be stated

- The recorded approval covered 11 pending migrations, including moving the former active trustee to pending verification; later read-only migration status reported 32 migrations applied. This follow-up applied no migration.
- Prior integration tests wrote disposable rows to temporary Neon and reported cleanup assertions passing. No seed/catalog/changelog/update-event write was performed in this follow-up. The earlier report records **zero changelog entries and zero update events** at its snapshot.
- I cannot produce an exact session-wide persistent row delta from current evidence: database identity was not independently matched for every runtime, and no before/after export or database audit log was captured. Treat earlier counts as dated snapshots, not a claim about the live inventory now. Preserve temporary Neon as the source of truth if users arrive; before returning to the quota-limited database, take a backup and perform a deliberate reconciliation, validation, rollback plan, and cutover.

### Next actions, in priority order

1. Sign in to Vercel and record the production deployment SHA plus the safe presence/shape of `MCP_SERVER_URL` (never print its secret values). Confirm the deployed `/api/mcp` route is the same-origin Streamable HTTP endpoint expected by current source. Use the authenticated health response's failure reason after the deployed code is confirmed; change settings only to the evidenced value, then redeploy with rollback recorded.
2. With a fresh authorized owner session, run production MCP `system_health`, an owner-scoped workflow call, and a wrong-owner denial test. A public `tools/list` result is not a substitute.
3. Configure CAS storage or make an explicit product decision that the feature is optional; verify cloud write, read, digest equality, and missing-object behavior, then refresh the admin health banner.
4. Verify the actual temporary-Neon identity, complete a disposable hosted E2E with cleanup, and capture a dated current inventory. Keep empty changelog/update data empty until a genuine reviewed release event is created, then test feed, mark-read, and detail navigation end to end.
5. Complete fresh-session billing/provider and Founder entitlement checks, then finish the route/page state matrix, mocks/static-claim scan, accessibility checks, duplicate implementation review, load/cost measurements, and production runbook/rollback exercise.

### State snapshot

- **Objective:** operate SkillOS with truthful health, authenticated owner-scoped MCP workflows, and verifiable database-backed product behavior.
- **Stage:** code and selected local/temporary-Neon paths are verified; production is reachable but degraded and not fully authenticated end to end.
- **Decisions:** keep all changes on `main`; treat temporary Neon as primary by builder instruction; do not invent changelog rows or claim MCP fully operational from public discovery; do not switch databases without reconciliation and rollback.
- **Artifacts:** application changes from the named branches are already ancestors of `main`; this continuation updates only this audit. Public MCP and health probes were read-only. No production settings, deployments, persistent rows, or migrations were changed in this continuation.
- **Next 3 actions:** verify Vercel deployment/configuration and restore the admin MCP health probe; run authenticated production owner/tenant tests; configure/verify CAS and then recheck the signed-in banner.
- **Date:** 2026-10-24 Africa/Nairobi.

## Follow-up — live status recheck and audit closeout checkpoint (2026-10-24 10:15 UTC)

**Status:** DRAFT — current public health evidence; not a release sign-off.
**Owner:** SkillOS builder (accountable); prepared by Codex.

### Production status rechecked

- Anonymous `GET https://founderskillos.xyz/api/health` at **2026-10-24T10:15:13.053Z** returned **207** with `status=degraded`. Database was connected; registry and public skill catalog were available; `casStorage=not_configured`; `degradedServices=["cas-storage"]`.
- Anonymous `GET https://founderskillos.xyz/api/mcp` returned **200**, `transport=stateless-streamable-http`, **49 tools**, **54 skills**, and deployed `protocolVersion=2025-03-26`. This confirms public gateway discovery is responding. It does not establish that the separately configured, authenticated admin health probe or owner-scoped tool calls work.
- The most recent authenticated admin health evidence in this audit (09:57:05Z) returned **207** with both `cas-storage` and `mcp-runtime`; its MCP runtime probe was unavailable. I did not perform a new authenticated check in this continuation. The exact MCP failure reason and production configuration remain unverified.
- Local `ServiceStatusBanner` renders the affected-service identifiers returned by `/api/health`; `health-polling.ts` maps `cas-storage` plus `casStorage=not_configured` to “CAS storage is not configured,” and `mcp-runtime` to “MCP runtime (unavailable or unconfigured)” when no detailed reason is available. The banner is therefore consistent with the recorded health payloads. Public MCP discovery returning 200 does not invalidate the separate MCP runtime warning.
- The evidence still does not isolate why CAS is not configured or why the authenticated runtime probe is unavailable. No Vercel setting, secret, deploy, production database, or provider configuration was changed.

### Work and repository state

- The incomplete local MCP protocol-negotiation edit was discarded before this checkpoint; no MCP structured-output/schema change was implemented or committed. Production continues to advertise `2025-03-26`.
- The checkout is on `main`. Before this report update, `main` was at `224d20f` and one commit ahead of `origin/main`; all five named `codex/*` branches had no commits absent from `main`; there were no active worktrees. Archived worktree snapshots remain unavailable and no unique missing commits were found.
- This checkpoint records only production evidence and the remaining-work audit. No application code, database rows, secrets, or production settings were changed. No tests were run in this continuation.

### Complete remaining-work audit

| Priority | Area | Evidence already recorded | Still needed for closure |
|---|---|---|---|
| P0 | Production MCP health and authorization | Public gateway, initialize, tool discovery, and anonymous read-only discovery responded; anonymous protected activation was denied as expected. Admin health previously reported MCP runtime unavailable. | Inspect the deployed Vercel commit/configuration with an authorized account; establish why the configured authenticated probe fails; run a fresh authenticated read-only tool call, an owner-scoped workflow path, and an explicit wrong-owner denial against the deployed code. Public discovery alone is not an end-to-end authorization test. |
| P0 | CAS storage and degraded banner | Current public health repeatedly reports `casStorage=not_configured`; the banner maps that value to CAS degradation. | Decide/configure the supported CAS provider; verify write, read, digest match, and missing-object behavior; inspect admin health and banner after the change. No provider credentials/settings were accessed here. |
| P0 | Deployment and rollback | Current public endpoint is reachable; source `main` and production may differ. | Confirm the exact Vercel production SHA and rollback target; deploy only reviewed commits; verify health and route behavior after deployment. This continuation did not deploy or push. |
| P1 | Database/source of truth | Builder designated temporary Neon as production-like and primary for new users until a deliberate later transfer. Earlier read-only status recorded 32 migrations applied and disposable integration tests with cleanup. | Confirm the exact temporary-Neon project identity safely; capture a current inventory/backup; verify app and worker use the same intended DB. No persistent writes or migrations were made this continuation. Before switching to original Neon, reconcile users, billing, governance, and app data and rehearse rollback. |
| P1 | MCP tool contracts and agent/model usability | Deployed list has 49 tools; local route definitions include descriptions and input schemas in protocol `tools/list`. | The GET metadata omits input schemas; outputs are primarily text and output schemas are not declared. Consider a version-aware, backward-compatible structured-output rollout and per-tool schema/permission/precondition/error/idempotency review. No such change was completed. |
| P1 | Workflows, SDK, agents, and runtime | Earlier audit records local tests, SDK owner/readiness checks, approval-gated workflows, checkpoints, and control-state handling. | Verify deployed tenant isolation and full worker/provider path. Provider execution is not proven exactly-once; a crash before checkpoint can lose a response; streaming and guaranteed cancellation remain gaps. Test SDK queue failures and workflow owner/approval gates end to end on the confirmed temporary DB. |
| P1 | Billing and entitlements | Earlier audit records dynamic quota preferences, notifications, invoice list and PDF/text routes, and provider-management links. | Verify provider test-mode checkout/webhooks/refunds, subscription lifecycle, fresh-session Founder entitlement, and protected API enforcement. Provider acceptance is not recipient delivery. |
| P1 | Changelog, updates, and deep links | Legacy marketplace routes were implemented and earlier production checks observed redirects; production changelog was empty in prior snapshots. | Do not seed fake release history. Publish a real reviewed event, then verify authenticated feed, read-state, and “View details” end to end; confirm current production deployment and links. |
| P2 | Full UI/API coverage and claims | Targeted audits and fixes are recorded; health no longer treats an empty public catalog as an outage. | The all-pages/all-sections audit is not complete. Build a route/page matrix for loading, empty, error, partial, denied, rate-limited, offline, and expired-session states; scan mocks/static claims and duplicate paths; verify accessibility and keyboard/screen-reader behavior. |
| P2 | Security and governance | Agent Passport IP/time constraints and cryptographic vote hardening are recorded with local regression coverage. | Verify deployed controls; complete trustee proof-of-possession; review active kill-switch orders and their effect on every direct API path. Production security behavior is not established by local tests. |
| P2 | Scale and operations | No scale-readiness claim is made. | Measure p50/p99 latency and error rates; load test representative endpoints; estimate request/DB/provider cost at 10x and 100x; add alert thresholds, rollback rehearsal, and an operator runbook. |

### Current closeout

The service messages appear because health is returning real degraded states: CAS is not configured publicly, and the last authenticated admin probe found MCP runtime unavailable. MCP's public gateway responds, but that is a different check. The cause of either provider/configuration issue is not established, so I cannot say the services are operational or dismiss the banner as false.

**Next actions:** (1) use authorized Vercel access to inspect deployed SHA and safe configuration presence and retrieve the admin probe failure stage; (2) fix or explicitly de-scope CAS and repeat cloud object checks; (3) run authenticated MCP owner/tenant checks on the deployed code; (4) verify temporary-Neon identity and backup before accepting users; (5) continue the page/route, billing, changelog, accessibility, and scale audit from the matrix above.

## Follow-up — branch reconciliation, update-event coverage, and live check (2026-10-24 10:20 UTC)

**Status:** DRAFT — implementation evidence checkpoint, not a production release sign-off.

### Branch reconciliation

- Refreshed `origin` and checked all five local `codex/*` branch tips plus the four fetched `origin/codex/*` tips with `git rev-list --count main..<branch>`. Every count was **0**: there are no commits on those branches that are absent from current `main`.
- Ran `git merge --ff-only` for each local and fetched remote branch. Each was already contained in `main`, so each merge was a no-op. No branch changes were dropped or reapplied. `git worktree list` contains only the main checkout; no active worktree remains.
- `main` was **two commits ahead** of the fetched `origin/main` before this follow-up, and those commits were audit documents. No push or deploy was made.

### Update-event implementation and verification

- Source review confirms public changelog creation/publication feeds `UpdateEvent`; `/api/sections/updates` reads published events and per-user `readAt`; `/api/user/new-content` counts unread events; `/api/user/section-views` and `/api/user/mark-viewed` persist read state. Link resolvers target existing changelog and marketplace routes. The associated implementation commits are already ancestors of `main`.
- Focused unit/regression checks passed **41/41** for MCP health probe, health/banner copy, changelog event publication, update read state, update query policy, and update links. Command from `platform`: `node --import tsx --test src/lib/mcp-health-probe.test.ts src/lib/health-polling.test.ts src/lib/changelog-update-events.test.ts src/lib/update-event-state.test.ts src/lib/updates-query-policy.test.ts src/lib/marketplace-update-links.test.ts`.
- `npx tsc --noEmit` passed from `platform`.
- Streamable HTTP and workflow authorization tests passed **6/6** using `node --import tsx --import ./scripts/register-server-only-test.cjs --test src/app/api/mcp/route.streamable.test.ts src/lib/workflow-mcp-auth.test.ts src/lib/workflow-mcp-client.test.ts`.
- **Database-test boundary:** the first MCP route test calls `GET /api/mcp`, which calls `getAllSkills()`, which attempts a Prisma `skill.findMany`. Its test process logged that `DATABASE_URL` was configured. This run made no intentional writes, but the database identity was not verified; therefore it is not counted as a confirmed temporary-Neon E2E. Until the target is confirmed, use the loopback test wrapper or pure tests for DB-backed routes.

### Fresh public production check

- At **2026-10-24T10:20:39.680Z**, anonymous `GET /api/health` returned **207** `degraded`: database connected, registry and catalog available, `casStorage=not_configured`, `degradedServices=["cas-storage"]`.
- At the same check, public `GET /api/mcp` returned **200**, Streamable HTTP, protocol `2025-03-26`, **49 tools**, **54 skills**. It still does not prove the admin-authenticated runtime probe or workflow owner isolation.
- No authenticated admin probe, production setting change, deploy, migration, temporary-Neon write, or original-database operation occurred in this follow-up.

### Still open

The production banner is supported by actual degraded health. CAS must be configured or explicitly de-scoped and verified with object operations. The authenticated MCP probe still needs a fresh owner session and the deployed failure-stage result. Vercel access and the exact active Neon project identity remain release prerequisites. Update-event persistence/read-state code is present and locally covered, but a real reviewed changelog entry and authenticated feed-to-detail E2E are still absent. The broader page/route states, billing providers and entitlements, agent provider/worker path, accessibility, duplicate/mock scan, load testing, cost model, and rollback runbook remain incomplete.

## Follow-up — complete local verification matrix and current production evidence (2026-10-24 12:10 UTC)

**Status:** DRAFT — broad local checks passed; production remains degraded and is not release-green.
**Owner:** SkillOS builder (accountable); prepared by Codex.

### Executed local verification

- platform: npm.cmd run test:all completed with exit code 0: 902 tests, 895 passed, 0 failed, 7 skipped. This wrapper directed database access to the local Docker Postgres instance at 127.0.0.1:5434/skillos_dev; it did not target Neon. The SDK portion passed 32/32.
- platform: npm.cmd run lint and npx.cmd tsc --noEmit both exited 0.
- platform: npm.cmd run build:local exited 0. Next.js 16.4.3 compiled, TypeScript completed, and the build generated 116 static pages.
- CLI: npm.cmd test passed 24/24 main tests and 5/5 DCS tests; npm.cmd run build exited 0.
- Runtime: npm.cmd run build exited 0; npm.cmd test passed 68/68 compiled tests. Registry integrity matched all 54 canonical skills, mirror checks passed 2/2, and mirror comparison found 65 files.
- These checks validate local code and the explicitly configured local test database. They do not prove production provider configuration or production tenant isolation.

### Tests still skipped and why

The seven skips are opt-in integration tests, not passing provider checks. Their gates are:

1. agent-execution-checkpoint.neon.integration.test.ts: requires SKILLOS_AGENT_EXECUTION_CHECKPOINT_E2E=1 and a named target.
2. durable-governance.integration.test.ts: requires SKILLOS_GOVERNANCE_E2E=1 and target temporary-neon or disposable-local.
3. billing-preferences-neon.integration.test.ts: requires SKILLOS_BILLING_PREFERENCES_E2E=1 and target temporary-neon.
4. workflow-graph.integration.test.ts: requires SKILLOS_WORKFLOW_GRAPH_E2E=1 and target temporary-neon.
5. The real Redis leases/epochs/PubSub test requires SKILLOS_TEST_REDIS_URL for a disposable Redis instance.
6–7. Paystack refund and Stripe invoice Postgres integration tests require their opt-in flags and the dedicated loopback skillos_billing_test database; they are not safe to redirect to Neon. Their wrapper is platform/scripts/test-billing-postgres.ps1.

I did not enable the Neon tests because this run did not independently verify that the active connection target is the builder-designated temporary Neon project. I did not enable billing integration tests against any database without confirming the wrapper’s dedicated test DB setup. No provider secrets, Neon rows, migrations, or production settings were changed.

### Production observations (read-only)

- Authenticated admin /api/health at 2026-10-24T10:29:38.520Z returned HTTP 207, status=degraded. Database was connected and its circuit was CLOSED; registry/catalog were available with 54 loaded skills and 4 memory records. CAS was not_configured and MCP runtime was unavailable with invalid_configuration. The affected services were cas-storage and mcp-runtime.
- Public read-only smoke requests returned 200 for /, /marketplace, /skills, /connectors, /changelog, /pricing, /governance, and /docs. /answers returned 307; its route-level expected-auth behavior is not yet established.
- Public /api/mcp returned HTTP 200 using stateless Streamable HTTP with 49 tools. Public /api/skills returned 52 visible skills. Public /api/health returned 207 with CAS degraded. Public discovery is not an authenticated owner-scoped tool-call test.
- The difference between 54 loaded registry skills and 52 public catalog skills is observed; this checkpoint does not establish whether the two hidden entries are intentional policy filtering. No empty-catalog inference is made.
- Vercel settings remain inaccessible from this session (the dashboard redirected to sign-in, and no authorized configuration interface is available). Therefore the invalid MCP configuration has not been repaired. No CAS provider has been provisioned or verified. The production service messages remain real and unresolved.

### Release status and next safe work

Green locally: platform test suite (with seven explicit skips), lint, typecheck, production build, CLI tests/build, runtime tests/build, and registry mirror integrity.

Not green in production: CAS storage is unconfigured; authenticated MCP runtime probe is unavailable due to invalid configuration; no authenticated production MCP workflow call or wrong-owner denial was proven; /answers 307 behavior needs source/contract verification; Neon-specific hosted E2E tests remain unrun until the target is confirmed. This is not a production release sign-off.

The next safe audit slice is to inspect /answers route/auth contracts and each skipped test’s setup/cleanup guard, then run only integration tests whose disposable target is positively identified. Production MCP/CAS settings require an authorized Vercel/provider configuration path and post-change verification; this checkout alone cannot change them.

## Follow-up — opt-in integration closure and fresh public production probe (2026-10-24 12:19 UTC)

**Status:** DRAFT — all seven opt-in integration scenarios exercised successfully; production is still degraded.

### Opt-in integration results

- Temporary-Neon-designated E2Es passed **3/3** in one serial run, with no migration command: agent response checkpoint/resume (15.7s), persisted quota-warning preference (7.2s), and conditional workflow graph persistence/routing (21.2s). Each test creates UUID-scoped fixtures and has cleanup in a finally block with deletion checks where implemented.
- Durable governance integration passed **1/1** (38.2s) against a fresh loopback-only Postgres container with no persistent volume. The test applied the 32 Prisma migrations only inside that disposable container; its fixture cleanup assertions passed, then the container was stopped and removed.
- Billing integration wrapper passed **2/2** against its dedicated loopback-only, no-volume Postgres container. Its Paystack refund idempotency/concurrency and Stripe invoice owner/idempotency checks passed; the wrapper restored environment variables and removed the container.
- Redis distributed-state test file passed **9/9**, including real cross-connection lease exclusion/release, monotonic epoch CAS, and Pub/Sub, against a no-volume Redis container bound to loopback. The test cleared its UUID-scoped keys; the container was removed afterward. The local image was selected by its immutable image digest; the lockfile resolved ioredis 6.0.0.
- One initial disposable-Redis readiness wrapper timed out before the test started. A diagnostic showed the container was running and returned PONG; I corrected the wrapper to use Docker's direct port mapping plus ping exit status, reran, and the real test passed. No product-code change was needed.
- Sanitized environment inspection confirmed the loaded DATABASE_URL is Neon and DATABASE_URL/DIRECT_URL resolve to the same host and database. Per the builder's prior direction and credential rotation, the three Neon tests were designated temporary-Neon runs. This session did not compare the provider project identity against Vercel configuration; no migration was issued and test fixtures were cleaned.

### Route and production recheck

- Source confirms /answers is authenticated: its server page redirects sessions without a user id to /login?from=/answers. The public 307 is expected, not a page failure. Its API separately checks authentication and per-user rate limits.
- Read-only production probe at 2026-10-24T12:18:41.379Z: /api/health returned HTTP 207 and status=degraded with degradedServices=[cas-storage]; /api/mcp returned HTTP 200, stateless Streamable HTTP, protocol 2025-03-26, 49 tools; /api/skills returned HTTP 200 with 52 visible skills.
- The latest public health response exposes CAS as degraded. The last authenticated admin response recorded earlier at 10:29:38Z additionally reported MCP runtime unavailable with invalid_configuration; I could not refresh that authenticated probe. Public MCP discovery does not verify authenticated tool calls or workflow tenant isolation.
- There is no Vercel CLI, project link, or Vercel deployment/configuration tool in this checkout/session. No provider configuration, code deployment, production database, or public data was changed. CAS remains unconfigured; the authenticated MCP configuration remains unresolved.

### Combined test status

The default platform suite remains recorded as 895 passed, 0 failed, 7 opt-in skipped, while each of those seven opt-in cases has now passed in the targeted safe environment described above. CLI and runtime suites/builds and platform lint/typecheck/build remain green from the prior checkpoint. This combined evidence is not a production readiness sign-off; provider-backed production health and owner-authenticated MCP remain open.

## Follow-up — App Router inventory and Paystack downgrade UI fix (2026-10-24 12:26 UTC)

**Status:** DRAFT — source inventory and one verified billing UI defect; full route behavior audit remains in progress.

### Route-surface inventory

- Enumerated source files directly: 72 App Router pages, 184 API route handlers, and 4 non-API route handlers.
- Only 22 of the 184 API route directories contain an adjacent route test file. Two page directories contain adjacent UI tests. This is a lower-bound indicator only: tests under src/lib and shared services are not counted as route-level coverage, and a test file does not prove the whole route contract.
- The app root has loading and error boundaries; 14 individual page directories have loading.tsx and one has error.tsx. These are file-presence counts, not proof that every component handles loading, empty, partial, error, denied, rate-limited, offline, and expired-session states.
- Largest API areas by handler count are admin (28), Agent Passport (22), billing (20), organizations (9), workflows (7), and OAuth (7). These remain the highest-priority route-contract and tenant-isolation audit slices.

### Billing endpoint and verified defect

- /api/billing/portal/payment-methods has no UI caller. Its GET deliberately returns no card credentials; its POST only returns a hosted Paystack management handoff and explicitly reports requestedPaymentChannelApplied=false. The subscription screen instead uses the canonical Paystack manage route or Stripe customer portal. This is an unused/overlapping API surface, not evidence that a payment method was changed. It remains in place pending API compatibility review; no caller was found in this source scan.
- Found a real bug in the subscription summary UI: its non-recurring Paystack downgrade fallback was nested inside a condition that only rendered when recurring-provider management was available. That made the Pro-to-Free control unreachable for active non-recurring Paystack users.
- Fixed on main in 8077c9e by resolving the summary action into manage/downgrade/none states and rendering the existing downgrade controls for active non-recurring subscriptions. This preserves the recurring provider handoff and does not claim a refund or external payment-method change.
- The new action-state regression tests passed 4/4; ESLint on the three changed files passed; platform TypeScript passed; production build passed and generated all 116 static pages. The change did not touch database records or provider settings.

### Remaining route audit

The inventory is not the full UI/API audit. Next, review authentication, owner/tenant scoping, validation, rate limits, error/empty states, and route tests in the admin, Agent Passport, billing, organization, workflow, OAuth, and API-key groups. Continue the page-by-page interaction-state and static/mocks scan after the highest-risk write paths. Production CAS and authenticated MCP still need provider configuration access unavailable in this session.

## Follow-up — admin identity and crypto-capability truth check (2026-10-24 12:31 UTC)

**Status:** DRAFT — source-level security transparency improved; production admin settings remain unverified.

### Findings

- The platform source scan found a hardcoded bootstrap admin identity fallback. A sanitized local environment probe reported ADMIN_CONFIG_VERSION unset, an email fallback resolved, and the GitHub handle input configured. This is a local configuration snapshot only; it does not establish the deployed Vercel state. No identity value is recorded here.
- The admin health scan previously checked the GitHub handle variable but did not report that an unversioned configuration leaves the source-embedded fallback enabled. It now reports that mode as a warning, errors when versioned configuration resolves no email or GitHub identity, and explicitly limits an OK result to resolved sources rather than claiming a successful provider-linked sign-in.
- Admin email decryption failures now log only component, check, and error type; they no longer print the raw error object. Authentication behavior, roles, secrets, and provider configuration were not changed.
- The MPC key-ceremony module uses toy/simulated arithmetic and an in-memory transport. Source search found no runtime caller under platform/src/app or platform/src/lib and no matching user-facing product claim in those surfaces. It is not verified or represented here as production cryptography.
- The TEE attestation route returns an explicit provider-unconfigured failure and has route tests asserting that caller-supplied measurements do not create or verify an attestation. The feature is currently unavailable without a provider verifier; no simulated attestation success was observed.

### Verification

- Admin identity health plus admin-access regression tests passed 6/6.
- ESLint passed on the changed files; npx tsc --noEmit passed.
- npm run build:local passed using the loopback Docker database wrapper; all 116 static pages were generated.
- A sanitized local health-helper probe returned warn for the current unversioned bootstrap configuration. This does not verify the production environment.
- Commit: 7c93898 (fix(admin): report bootstrap identity fallback), on main. No production settings, database rows, migrations, or secrets were changed.

### Open items

Inspect production ADMIN_CONFIG_VERSION and identity-source presence through authorized Vercel access; only then can the actual deployed admin configuration be classified. Keep the source fallback until a deliberate, reviewed configuration cutover avoids locking out the owner. The toy MPC module needs a product decision and a vetted cryptographic design before any production use; do not describe it as a real threshold-key ceremony. Continue the route-by-route authorization and UI-state audit.

## Follow-up — OAuth/API-key hardening and live MCP verification (2026-10-24 13:08 UTC)

**Status:** DRAFT — local security slice verified; production remains degraded and this slice is not deployed.
**Owner:** SkillOS builder (accountable); prepared by Codex.

### Live production evidence

- A direct authenticated MCP check at 2026-10-24T12:37:02Z completed health, registry listing, caller identity, `get_skill_info`, and one `activate_skill` call. The activation succeeded for the tested identity and skill. The user-provided HTTP 403 therefore did not reproduce with that test credential; it may be specific to another client, identity, or authorization context. This is one live tool execution, not proof that all 49 advertised tools work.
- The authenticated admin health endpoint at 2026-10-24T13:00:40.987Z returned `status=degraded`, database connected, registry/catalog available with 54 skills, `casStorage=not_configured`, and `mcpRuntime=unavailable` with `failureReason=invalid_configuration`; `degradedServices` included `cas-storage` and `mcp-runtime`. The production home page displayed the corresponding degraded banner.
- Source inspection confirms the workflow executor already uses Streamable HTTP and only accepts `MCP_SERVER_URL` at the application origin and `/api/mcp`. The source is not using the old SSE transport. The production environment value cannot be inspected here: Vercel CLI is unavailable and the checkout has no Vercel project link. No deployment variable, provider configuration, or production code was changed.
- The user-provided report of successful database health and 54 registry artifacts is consistent with the fresh health probe. The direct activation pass does not clear the separate workflow-runtime warning or CAS warning.

### OAuth and API-key implementation

- New OAuth clients store high-entropy client secrets as SHA-256 digests; existing plaintext registrations remain accepted for compatibility and still need planned rotation.
- Authorization validates redirect schemes and exact registered URIs (with loopback-port handling), grant registration, declared scopes, and S256 PKCE. The token endpoint now requires S256 PKCE for confidential and public clients, consumes codes atomically, verifies account state, rotates refresh tokens, and revokes a token family if a refresh token is replayed.
- OAuth revocation now records access-token JTI and family revocations. MCP and userinfo authorization consult that state and fail closed on database lookup failures. The additive migration `20261024120000_oauth_token_revocation_and_replay_protection` creates the family/revocation state and indexes.
- API-key listing/counts exclude revoked and expired keys. Authorization rechecks that a cached key is still active in the existing user lookup, so failed Redis invalidation cannot preserve a revoked key's access.
- Compatibility note: an authorization code created before this change without an S256 challenge can no longer be exchanged; the client must restart authorization. Previously issued JWTs without a JTI/family claim remain unrevocable individually until they expire. The existing access-token TTL bounds new tokens to one hour.

### Verification and data boundary

- Focused OAuth, API-key, MCP Streamable HTTP, authenticated `system_health`, and workflow authorization tests passed **21/21** with `node --import tsx --import ./scripts/register-server-only-test.cjs --test src/lib/oauth-security.test.ts src/lib/api-key-state.test.ts src/app/api/oauth/token/route.test.ts src/app/api/oauth/revoke/route.test.ts src/app/api/mcp/route.streamable.test.ts`.
- ESLint passed on all modified source and test files; `npx tsc --noEmit` passed; `git diff --check` passed.
- `npm run build` passed against an isolated loopback-only, no-volume PostgreSQL 16.4 container after all 33 migrations were applied there; Next.js generated 116 static pages. The container was removed by the wrapper. The OAuth token-family PostgreSQL integration test previously passed 1/1 against a separate disposable Postgres instance.
- No migration or test fixture was applied to temporary Neon or the original database. The new migration must be reviewed and applied to the selected shared database before deploying this code; do not deploy first, because the new Prisma queries require its columns and table.
- No push or deployment was made. This source change is local to the `main` checkout and is not present in `origin/main` or production.

### Remaining release blockers

1. Inspect and correct the production `MCP_SERVER_URL` through an authenticated Vercel project session; set it to the canonical `https://founderskillos.xyz/api/mcp` only after confirming the actual project and environment, then rerun authenticated admin health and an owner-scoped workflow run plus wrong-owner denial.
2. Select and configure a real CAS object-storage provider, then verify write/read/digest/missing-object behavior; do not suppress its degraded health state.
3. Obtain the explicit database-migration checkpoint for this new OAuth migration, apply it first to the builder-designated temporary database, verify its target and migration status, then deploy reviewed code and run post-deploy OAuth revocation, tenant-isolation, and workflow checks.
4. Continue the broad page/API audit. Billing provider behavior, per-route tenant isolation, remaining UI state coverage, accessibility, static/mock claims, scale/load limits, cost thresholds, and rollback rehearsal are still not completely verified.

## Follow-up — changelog “View details” route check (2026-10-24 13:16 UTC)

**Status:** DRAFT — the selected production skill-detail route responds; the original localhost click could not be reproduced in this environment.

- The browser evidence selected “New Skill: Agentic Orchestrator.” Current source generates canonical skill links under `/skills/<skillName>`; historical `/marketplace/skills/<id-or-name>` links resolve through the compatibility redirect.
- Read-only production checks returned HTTP 200 for `/skills/agentic-orchestrator` with the expected page heading, and HTTP 200 for `/marketplace/skills/agentic-orchestrator` after redirect to that canonical page. The specific production skill page therefore did not reproduce the reported 404.
- Public production `GET /api/changelog?limit=3` returned an empty entry list, and `/api/changelog/latest` returned `entry: null`. There is no published production changelog detail target to click-test; no synthetic release data was inserted.
- The browser comment refers to `localhost:3000`, but no process was listening on that port during this check. The authenticated local tooltip link and its destination could not be captured from the original run. No code change was justified by the evidence collected; if the issue recurs locally, capture the exact href and response status from the click.

## Follow-up — MCP activation authorization and shared API-key validation (2026-10-24 13:25 UTC)

**Status:** DRAFT — source fix and local checks verified; not pushed or deployed.

### Findings and changes

- The MCP `activate_skill` handler classified scopes by parsing their text. An OAuth token that included identity scopes such as `openid`, `profile`, or `email` alongside `mcp:read` could therefore be mistaken for a comma-separated skill-name allowlist and incorrectly rejected with 403. The handler now uses the authenticated credential type and explicitly requires MCP read permission for OAuth and permission-scoped API keys; legacy API-key skill allowlists remain enforced, and workflow tokens retain their earlier explicit run/skill gate.
- The exact user-reported credential was not available for a replay, so this is a source-confirmed defect matching the reported failure mode, not proof that it was the only cause of that production 403. Plan/quota denial remains a separate possible 403 path.
- Knowledge query, crawl, ingest, and founder-knowledge APIs had separate API-key hash lookups and time checks. They now use the shared API-key validator for expiry, revocation, and current account status. The three knowledge write routes also use the shared caller-scope gate: read-only keys may read, but cannot delete, poll feeds, crawl, or ingest. Knowledge administration role and account-status checks are centralized; founder knowledge continues to reject read-only keys.

### Verification

- MCP scope, knowledge authorization, API-key lifecycle, and shared user-API authorization tests: **18/18 passed**.
- `npm run test:mcp`: **5/5 route/MCP tests passed**, including a route-level `software_architect` activation using an OAuth token with identity scopes (test identity and quota delegates are mocked; the canonical artifact is loaded), the SDK-backed Streamable HTTP handshake, and workflow tenant/skill denials; the SDK suite reported **32/32 checks passed**.
- ESLint on all changed source and test files, `npx tsc --noEmit`, and `npm run build:local` passed after the MCP and knowledge authorization changes. The local build generated **116/116** static pages using the loopback Docker database wrapper; it did not target Neon or production.
- `git diff --check` passed after the source and test changes; it will be rerun after the final documentation edit.

### Production read-only recheck

- At 2026-10-24 13:25 UTC, unauthenticated `GET /api/health` returned HTTP 207 with overall `degraded`; its public service summary showed database and skill catalog operational, CAS storage `not_configured`, and circuit breaker closed.
- Public `GET /api/mcp` returned HTTP 200 with discovery health `ok` and 54 skills. Public `GET /api/skills` returned HTTP 200 with 52 records. These read-only responses do not prove authenticated tool execution or all tools operational.
- The Vercel CLI is unavailable and this checkout has no linked Vercel project. No MCP environment setting, database, production data, or deployment was changed. The prior authenticated admin health evidence still reported `mcpRuntime=unavailable` with `invalid_configuration`; it was not independently rechecked in this pass.

### Remaining operational gates

1. Obtain authenticated Vercel project access to inspect and correct `MCP_SERVER_URL`; deploy the reviewed code only after the database migration gate below, then rerun authenticated owner activation and owner-scoped workflow / wrong-owner denial.
2. Configure a real CAS provider in the intended Vercel environment and verify its write/read/digest/missing-object behavior. Keep health degraded until this works.
3. Before deploying code that includes the OAuth revocation migration, verify the target database and migration status and apply the approved migrations in order; then run live OAuth revocation, MCP tenant-isolation, and workflow tests.
4. Continue the route/page audit; this slice does not establish complete operational readiness for billing, connectors, Agent Passport, UI states, CLI/runtime, costs, or 10x/100x load.

## Follow-up — registry key scopes and write-operation permissions (2026-10-24 13:38 UTC)

**Status:** DRAFT — source fixes and local verification passed; this slice is not yet committed or deployed.

### Findings and changes

- The authenticated `/api/skills` handler treated the standard API-key scopes `full` and `read_only` as skill names. The platform runtime calls this endpoint with `SKILLOS_API_KEY`; with a normal `full` key, the Prisma query could filter to the literal skill name `full` and return an empty catalog. The route now uses the shared scope resolver, preserving legacy skill allowlists while leaving standard permission scopes unfiltered.
- The duplicate `/api/mcp/activate` route made the same allowlist mistake. It now shares MCP activation read-scope and skill-allowlist handling with `/api/mcp`.
- `/api/skills/submit` and `/api/workflows/[workflowId]/approve` accepted any valid API key, including `read_only`, for write operations. They now require the shared `write` scope; workflow ownership and the contribution review gate remain enforced.
- The CLI/runtime calls to `/api/skills` were confirmed in source. This pass did not run the external runtime with a production API key, so the deployed symptom is source-matched but not live-replayed.

### Verification

- Shared API-key lifecycle, knowledge authorization, MCP-scope, and user-API authorization tests: **18/18 passed**.
- `npm run test:mcp`: **5/5** MCP route tests passed, including Streamable HTTP and the OAuth-scope activation regression; the SDK suite reported **32/32 checks passed**.
- ESLint on changed source/tests and `npx tsc --noEmit` passed. `npm run build:local` passed and generated **116/116** static pages through the loopback Docker database wrapper.
- These tests establish local code behavior only; `/api/skills` scope filtering, the legacy `/api/mcp/activate` route, and the two protected write routes were not live-tested against production.

### Release state

- All code changes in this follow-up are local to `main`; no database, production environment, or deployment was changed. Production health remains at the prior read-only observation: degraded because CAS is not configured, with authenticated admin health previously reporting invalid MCP workflow endpoint configuration.
- The checkout still has no Vercel CLI or linked project. Before production use, commit this slice, apply the approved database migration checkpoint in order, then correct the Vercel MCP endpoint and configure/verify CAS through authenticated project access.

## Follow-up — MCP API-key activation regression and CLI inspection (2026-10-24 13:52 UTC)

**Status:** DRAFT — source-level fixes and local verification passed; production remains partially degraded pending deployment and provider configuration.

### Activation 403 diagnosis

- Compared the reported `platform_owner` / Enterprise API-key case with the code at `origin/main` (`9d7bbb2`). That code treated every non-`full`/`read_only` API-key scope as a comma-separated skill-name allowlist. A conventional permission scope such as `read,write,admin` therefore denied `software_architect` with HTTP 403 even though the credential had read permission.
- The local `main` commits `a5ede5c` and `24ffc5b` replace that parsing with separate permission-scope and legacy skill-allowlist handling. This matches the observed symptom and removes the source-level false denial.
- Added an `/api/mcp` route regression using the exact `read,write,admin` scope shape and a platform-owner test identity. The full route loads the canonical `software_architect` artifact and reserves the test quota successfully. This proves local behavior with test delegates; it does not prove the deployed production route has the fix.

### CLI inspection correction

- `skillos inspect` requested the removed/unsupported `/api/skills/<slug>` path and expected a legacy `content` response. It silently fell back to local files, so users could see stale data without knowing its source.
- It now requests `/api/skills/manifests/<slug>`, parses the current `prose.content` and metadata fields plus historical response shapes, reads YAML frontmatter, and reports whether the result came from the platform or local registry. It also returns the machine-readable manifest and its generated/explicit status. Fallback output includes the remote failure reason.
- The live built CLI returned `software_architect` from `https://founderskillos.xyz`: source `platform`, title `Software Architect`, version `1.0.3`, 13 recognized components (metadata plus 12 body components), and the generated policy manifest. The direct platform manifest endpoint returned HTTP 200. One earlier CLI invocation fell back to the local copy; two later live invocations succeeded remotely. The initial fallback reason was not captured, so that first failure remains unexplained.

### Verification and live state

- `cli`: `npm test` passed (5 DCS tests plus 30 CLI tests); `npm run build` passed. Six focused inspection tests cover endpoint construction, current and historical response shapes, malformed payloads, remote output, and visible local fallback.
- `platform`: `npm run test:mcp` passed (32 SDK checks and 6 MCP route tests), including OAuth identity scopes, the new standard API-key scope regression, Streamable HTTP, and workflow tenant/skill denials. ESLint on the changed route test and `npx tsc --noEmit` passed.
- Read-only production recheck at 2026-10-24 13:50 UTC: `/api/health` returned HTTP 207 degraded with `cas-storage`; public `/api/mcp` returned HTTP 200 with Streamable HTTP discovery and 54 skills; `/api/skills` returned HTTP 200 with 52 entries. These public routes do not establish owner-authenticated activation.
- Current local process environment has no `MCP_SERVER_URL` or R2/S3 CAS configuration variables. This says nothing about hidden Vercel environment values. The earlier authenticated health evidence still reports an invalid MCP workflow endpoint; public discovery does not contradict it.
- No live API key was available for a fresh authenticated production activation request. The user's supplied 403 test is consistent with the exact source defect, but only a deployed fix plus a fresh tool call can close it.
- No push, deployment, database migration, CAS write, or Vercel environment change occurred. Production CAS is still unconfigured according to live public health; user-authenticated MCP workflow status remains unresolved. Remaining provider setup requires Vercel project access and a configured durable S3-compatible CAS provider, followed by authenticated runtime and object round-trip checks.

## Follow-up — complete local regression run (2026-10-24 14:00 UTC)

**Status:** DRAFT — full local regression suite completed; production release gates remain open.

- Ran `npm run test:all` from `platform`. Its `with-local-database.ps1` wrapper explicitly targets `127.0.0.1:5434/skillos_dev`; it does not start, seed, reset, or migrate a database. The command exited successfully: **939 total platform cases, 931 passed, 0 failed, 8 skipped**, followed by **32/32 SDK checks passed**.
- The eight skips are opt-in hosted-database/provider scenarios, not passing results. Several have separate targeted evidence earlier in this audit; this full-suite run itself touched only the loopback Docker database and did not mutate Neon.
- Reconfirmed `cli` after exposing the machine-readable manifest and making fallback visible: `npm test` passed (**5 DCS + 30 CLI**), `npm run build` passed, and the live CLI returned the platform manifest with `manifestGenerated=true`. An earlier live invocation fell back once; the following two returned platform data, so intermittent remote fallback remains observable but its initial cause is unknown.
- These results improve local confidence only. Production MCP activation still needs a fresh authenticated call after deployment; CAS and workflow endpoint configuration still need provider-side correction and health verification.

## Follow-up — transient public database health result (2026-10-24 14:02 UTC)

**Status:** DRAFT — production public endpoints were rechecked; no configuration or data changed.

- One public `/api/health` response at `2026-10-24T14:01:22.495Z` returned HTTP 207 with database unavailable. A later response at `2026-10-24T14:01:58.202Z` returned HTTP 207 with database connected and CAS `not_configured`. A post-cache-window request at `2026-10-24T14:02:44.002Z` was a Vercel cache miss and again returned HTTP 207 with database connected and CAS `not_configured`. The health handler caches public snapshots for 30 seconds, so three identical responses within one window were one cached observation, not three independent database probes.
- At the later check, public `/api/mcp` returned HTTP 200 (`stateless-streamable-http`, 54 skills), `/api/skills` returned HTTP 200 (52 entries), and the `software_architect` manifest returned HTTP 200 with prose and a machine manifest. These are read/discovery paths and do not verify authenticated activation, writes, or continuous database availability.
- Production health is therefore not fully green: CAS remains unconfigured, a transient database health failure occurred, and the authenticated MCP workflow status remains unverified after the local authorization fix. A fresh health probe after the cache window plus an authenticated production tool call is still required.
- The workspace still has no connected Vercel account or local Vercel CLI/project link. No deployment or production setting was changed.

## Follow-up — environment-variable inventory and live health recheck (2026-10-24 14:45 UTC)

**Status:** DRAFT — exact configuration names and health state recorded; no provider secret, production setting, or database value was changed.

### Current health evidence

- Local `GET /api/health` returned HTTP 200, `healthy`, database `connected`, and `casStorage=local_only`.
- Production `GET /api/health` returned HTTP 207, `degraded`, database `connected`, and `casStorage=not_configured`; the public degraded-service list contained only CAS at this check.
- Local and production `GET /api/mcp` both returned HTTP 200 from the `stateless-streamable-http` gateway. These anonymous checks do not establish authenticated skill activation, workflow execution, or tenant isolation.
- The current public health response does not report an MCP degradation. A fresh authenticated admin health probe was unavailable, so a previous admin-only invalid-endpoint report is not independently closed by these anonymous checks.

### Configuration inventory

- Production CAS needs one durable provider family. R2 variables: `CAS_R2_ACCOUNT_ID`, `CAS_R2_BUCKET`, `CAS_R2_ACCESS_KEY_ID`, and `CAS_R2_SECRET_ACCESS_KEY`; `CAS_R2_KEY_PREFIX` defaults to `cas/`. S3 alternative: `CAS_S3_BUCKET`, `CAS_S3_ACCESS_KEY_ID`, and `CAS_S3_SECRET_ACCESS_KEY`; region defaults to `us-east-1`, with endpoint/path-style settings only for compatible providers.
- Local development is already healthy with `casStorage=local_only`; cloud CAS keys are optional locally. Production-like local testing should use a separate development bucket.
- Local `.env` and `.env.local` have non-empty `NEXT_PUBLIC_URL`, `MCP_SERVER_URL`, database, auth, OAuth, connector-encryption, OpenAI/Anthropic, and Inngest entries. A presence-only check confirmed local `NEXT_PUBLIC_URL=http://localhost:3000` and `MCP_SERVER_URL=http://localhost:3000/api/mcp` or loopback-equivalent. `WORKER_SECRET` is absent and `WORKFLOW_EXECUTION_ENABLED` is not true. Values were not printed or recorded; their provider validity/quota was not tested by that inventory.
- Production derives `/api/mcp` from `NEXT_PUBLIC_URL`; the hosted endpoint does not require a separate `MCP_SERVER_URL` or `MCP_AUTH_TOKEN`. If admin health still returns `invalid_configuration`, set Vercel `NEXT_PUBLIC_URL` to the root origin `https://founderskillos.xyz` and deploy code containing the same-origin resolver. Local workflow execution requires the local `MCP_SERVER_URL` ending exactly in `/api/mcp`.
- Real workflow execution additionally needs `WORKFLOW_EXECUTION_ENABLED=true`, `WORKER_SECRET`, an Auth.js secret of at least 32 bytes, and `OPENAI_API_KEY`; Vercel also needs `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`. Local development may use the Inngest dev server without cloud keys. The checked local configuration currently keeps workflows disabled.
- `platform/.env.local.example` was corrected: it now points local workflow execution at the platform’s `/api/mcp` endpoint and identifies `MCP_RUNTIME_PORT`/`MCP_AUTH_TOKEN` as optional credentials for the separate standalone HTTP/SSE runtime only.
- Feature-only keys are itemized in `platform/DEPLOYMENT_READINESS.md` for sign-in, connector encryption, founder media, agent seats, search, email, billing, and Redis. Those credentials are not needed to clear the current public CAS warning.

### Verification and remaining gates

- Current MCP activation regression uses the reported `read,write,admin` API-key scope shape and the canonical Codebase Audit Before Build skill. The route-level MCP suite, full platform typecheck, health suite, changelog suite, local build, and overall local test suite have passed in this working session as recorded above. Passing local tests do not establish the production deployment is on that code.
- The authenticated production activation and wrong-owner denial still need replay after the current `main` commit is deployed, using a fresh user-owned credential entered only in the MCP client. Do not paste the key into chat.
- CAS remains the sole public production health degradation at the latest read-only check. Configure and verify an R2/S3 write-read-digest round trip before calling production health green.
- No Vercel environment values, production records, or deployments were changed. The current audit and deployment checklist document the exact values the builder must add through the provider dashboard; after that, rerun authenticated admin health, MCP activation, workflow ownership denial, and CAS object round-trip.

## Follow-up — temporary Neon feedback migration and initial MCP CORS probe (2026-10-24 18:17 UTC; historical checkpoint)

**Status:** The approved temporary-Neon migration and its write/read smoke are verified. The CORS source fix is committed and pushed, but the live deployment has not yet exposed its new headers. Production is still not fully green.

### Temporary Neon migration and smoke

- The builder explicitly approved `20261024145500_add_durable_assistant_feedback` for the temporary Neon target. Before the write, Prisma reported 34 migrations and exactly this one pending. `npx prisma migrate deploy --schema=prisma/schema.prisma` applied that migration successfully. An immediate status retry hit a transient `P1001`; the next status check reported **34 migrations found; database schema is up to date**.
- A disposable `user_guide` feedback row was written through `recordAssistantFeedback`, read back by its unique source/key, and counted. Cleanup deleted that exact generated fixture and verified its count returned to zero. The smoke checked the configured Neon project and matching pooled/direct database paths before connecting; it did not read existing feedback or other user rows.
- The repo-configured Neon project was treated as the builder-designated temporary target. Its project identifier was not independently compared against the quota-limited original database, so that distinction rests on the builder's designation and active repo configuration. No second database connection was made, and no catalog rows or release events were seeded.

### Cross-origin MCP gap and code change

- A production probe at 18:17 UTC observed `OPTIONS /api/mcp` from `https://chatgpt.com` returning **204 without `Access-Control-Allow-Origin`**. `GET /api/mcp` returned discovery status `ok`, Streamable HTTP transport, and 54 skills; this does not prove authenticated MCP tool execution. Public `/api/health` returned **degraded**, with `cas-storage` as the listed degraded service.
- The route's Bearer-origin check previously admitted a remote POST at the authorization-screening layer but the route lacked an explicit CORS preflight handler and did not add CORS headers to POST responses. Browser-based clients therefore could not complete/read that cross-origin exchange.
- Commit `cdb2383` adds a bounded POST/OPTIONS preflight, validates requested headers, reflects the requesting origin, adds `Vary: Origin`, and exposes CORS to external POSTs only when an explicit Bearer header is present. External origins receive no cookie credentials. Configured origins retain credentials, while the route continues to reject foreign session-only requests and validates every Bearer token before tool execution.
- The deployed endpoint still returned the pre-fix `204` with no allow-origin header in the first check after pushing. Deployment completion is not established; do not report the remote browser MCP path as fixed until a fresh production preflight and authenticated tool call pass.

### Source, branches, and verification

- `cdb2383` (`fix(mcp): support authorized cross-origin clients`) is pushed to `origin/main`. The changes are on `main`, not a separate implementation branch.
- The tips of `codex/local-health-containment`, `codex/readiness-hardening`, `codex/readiness-hardening-next`, `codex/readiness-release`, and `codex/workflow-mcp-streamable` are all ancestors of `main`; each has zero commits that are unique to that branch. There are no active Git worktrees. Both archived build-check worktree restore attempts reported missing snapshots, and their checkout paths do not exist; any uncommitted archived-only content is therefore unavailable for comparison.
- MCP checks passed: 49 registered tool names matched inventory; **32/32 SDK checks** and **13/13 route tests** passed. `npx tsc --noEmit`, ESLint on the changed MCP route/tests, and `git diff --check` passed. `npm run build:local` passed and generated **116/116** pages using the loopback Docker database wrapper.
- These are local source/build and temporary-Neon migration/write-read results. They are not evidence of a full production audit, authenticated production activation, wrong-tenant denial, CAS round-trip, or a green production health state.

## Follow-up — production MCP CORS rollout probe (2026-10-24 18:19 UTC; updated by later checks below)

**Status at this checkpoint:** Live cross-origin preflight and invalid-token rejection were verified; authenticated tool execution was not yet tested. The later update below records one successful read-only tool call.

- After the push had time to roll out, `OPTIONS /api/mcp` from `https://chatgpt.com` returned **204**, `Access-Control-Allow-Origin: https://chatgpt.com`, methods `POST, OPTIONS`, the bounded MCP header list, and `Vary: Origin`; it did not return `Access-Control-Allow-Credentials` for that remote origin.
- A cross-origin `tools/call` using a deliberately invalid test Bearer token returned **401** with MCP error code `AUTH_REQUIRED` and the matching allow-origin header. This verifies the deployed path does not treat CORS as authentication and does not execute the tool for an invalid credential.
- A short-lived `read_only` API key for a uniquely named synthetic user was inserted into the builder-designated temporary Neon project, then used from a cross-origin production request to call `get_skill_info(software_architect)`. The production endpoint returned HTTP **200**, a valid JSON-RPC result containing the canonical “Skill Information: Software Architect”, and `Access-Control-Allow-Origin: https://chatgpt.com`. The exact synthetic API key and user were deleted; a separate cleanup query found **zero** rows remaining with the test-only user prefix or key name. Existing users and credentials were not read or changed.
- The initial post-delete count check raised a Prisma client error; a separate direct Neon query then confirmed both test-only user and API-key counts were zero. Do not interpret the first failed count request as an unverified cleanup.
- Public `GET /api/mcp` returned discovery `ok`, `stateless-streamable-http`, and 54 skills. Public `/api/health` remained **degraded** with `cas-storage` as the reported degraded service. These checks do not prove a successful authenticated activation, workflow ownership isolation, or CAS storage operation.
- No production credential or configuration was changed. The authenticated call proves one live read-only MCP tool path against the temporary database; it does not prove `activate_skill`, workflow execution, wrong-tenant denial, all registered tools, or long-running reliability. No user's valid key was copied into the terminal or chat.
- The live header behavior matched the pushed CORS fix. The Vercel deployment identifier and exact deployed commit were not available from this workspace, so the verified claim is the observed production behavior, not a provider-side deployment record.

## Follow-up — legacy marketplace links and billing edge audit (2026-10-24 19:45 UTC)

**Status:** The marketplace legacy-link behavior is verified live. Two invoice-rendering defects are fixed and locally verified. Provider-managed pause/resume remains intentionally unavailable because Paystack's disable/enable operations do not represent a safe pause.

### Production link check

- `GET https://founderskillos.xyz/marketplace/agentic-orchestrator` returned **307** to `/skills/agentic-orchestrator`.
- `GET https://founderskillos.xyz/marketplace/skills/agentic-orchestrator` returned **307** to `/skills/agentic-orchestrator`.
- The canonical page `/skills/agentic_orchestrator` returned **200**; following the first legacy URL ended at `/skills/agentic-orchestrator` with **200**. This confirms the known skill-name legacy paths do not yield the reported 404. The public `/api/changelog` endpoint returned zero rows at this check, and `/api/sections/updates` requires authentication; therefore the exact authenticated update card's persisted `itemRef` was not inspected.
- The public changelog API returned `200` with **zero entries**; `/api/changelog/latest` returned no entry, and the authenticated updates/user-content routes returned **401** without a session. The browser screenshot was from localhost, so it does not prove that those same update records exist in production. Production `/api/mcp` discovery at 19:42 UTC reported **49 tools** and **54 skills**; health was still degraded only for CAS storage.

### Invoice implementation correction and fixes

- Source inspection confirms invoice PDF generation was already implemented in `src/lib/invoicing.ts`, served by the owner-scoped `/api/billing/invoices/[invoiceId]?format=pdf` route, and linked from the invoice-history UI. Earlier audit wording that suggested PDF generation might be unavailable was an unverified lead and is incorrect; provider-issued invoice coverage remains separate from SkillOS-rendered invoice documents.
- The existing renderer treated every currency's minor units as cents. It now uses the currency's `Intl.NumberFormat` fraction digits (with a deterministic two-digit fallback only for invalid historical currency codes), so zero-decimal and three-decimal currencies render correctly.
- The existing one-page PDF renderer clipped invoices containing enough refund lines. It now paginates at a named page line limit and builds a page tree, per-page content objects, and cross-reference offsets for every page.
- Focused invoice tests passed **5/5**, covering UTC date/text facts, currency precision (KES/JPY/KWD), processed refunds, escaped user content, valid cross-reference offsets, and two-page output for 50 refunds. ESLint, `npx tsc --noEmit`, and the local production build passed; the build generated **116/116** pages against loopback Docker Postgres. No invoice rows or provider billing state were modified.
- The payment-method API's GET/POST are not called from the UI. The active subscription UI instead sends Stripe customers to Stripe's portal and Paystack customers to the existing Paystack management route. Paystack, not SkillOS, controls the available payment methods; the payment-method POST explicitly returns `requestedPaymentChannelApplied: false`. This is a redundant provider-handoff API, not evidence that a new card/bank/USSD method was added or stored. No payment-method data or provider state was read or changed.

### Paystack pause/resume decision evidence

- As of 2026-10-24, Paystack's official subscription API exposes `POST /subscription/disable` and `POST /subscription/enable`, each requiring a subscription code and email token. Its hosted management link supports subscription management, including updating a payment authorization and cancellation. These are provider lifecycle controls, not a neutral pause operation. [Paystack Subscription API](https://paystack.com/docs/api/subscription/) and [Paystack Subscriptions](https://paystack.com/docs/payments/subscriptions/).
- SkillOS's current webhook handler treats `subscription.not_renew` as period-end cancellation and `subscription.disable` as immediate subscription teardown. The current `/api/billing/paystack/pause` and `/resume` routes return explicit 409 responses without changing local or provider state, and the UI does not present them as active controls. Keep these honest 409s until a user-approved product contract models stop-renewal, access through the paid-through date, the required email token, provider confirmation, webhook ordering, idempotency, and compensation. No billing-provider request was made in this audit.

## Follow-up — post-push public production probe (2026-10-24 19:50 UTC)

- `/api/health` returned **degraded**, with CAS storage as the sole listed degraded service. `/api/mcp` discovery returned `ok`, Streamable HTTP, **49** registered tools, and **54** skills. A ChatGPT-origin preflight returned **204** and `Access-Control-Allow-Origin: https://chatgpt.com`. The legacy Agentic Orchestrator marketplace path redirected to the canonical skill route and finished with **200**.
- `main` and `origin/main` were aligned at `c43dd49` when checked. These public responses do not identify the Vercel deployment commit. No authenticated invoice row was available for a production PDF download check, so the new currency and multipage renderer changes are locally verified and pushed but not independently verified through a production invoice download.
- Current open release gates remain the CAS provider round-trip, authenticated MCP activation and workflow owner-denial, a real test-mode billing/webhook round-trip, agent execution/provider checks, and the exhaustive route/page/mock/accessibility/scale audit. This is a progress checkpoint, not project completion.

## Follow-up — agent checkpoint and Anthropic model compatibility (2026-10-24)

- The agent response-checkpoint unit suite passed **6/6**. The temporary-Neon E2E passed **1/1**: a stub provider response was durably checkpointed while paused, resumed from storage without a second provider call, finalized successfully, and its unique execution, seat, and user fixtures were deleted and verified absent. The configured database host was the builder-designated temporary Neon project; no existing user rows were queried or changed.
- A current Anthropic provider-compatibility review found that the agent worker passes `temperature: 0.7` to the default `claude-sonnet-5`. Anthropic's API documentation says Claude 4.7 and later accept only default sampling settings on the older API version; API version `2026-10-21` removes `temperature`, `top_p`, and `top_k` for all models. [Anthropic API versioning](https://platform.claude.com/docs/en/api/versioning) [Anthropic model deprecations](https://platform.claude.com/docs/en/about-claude/model-deprecations).
- `AnthropicAdapter` now omits temperature for Claude 4.7+ and model aliases it cannot classify, while retaining requested temperatures for versioned earlier models. The Settings page now explains that some Anthropic models use provider defaults. The adapter remains pinned to API version `2023-06-01`; migration to the new API version is a separate compatibility task.
- Adapter, LLM, and egress regression suites passed **33/33**. `npx eslint` on changed files, `npx tsc --noEmit`, and `git diff --check` passed. `npm run build:local` passed and generated **116/116** pages with the local Docker database wrapper. These checks prove request construction locally, not a successful paid Anthropic API call or production credential availability. No external model request was made.
- The SDK workflow owner/readiness/approval/queue-failure guards were already present in `main` and have regression coverage; no duplicate implementation was added. Remaining release gates still include the CAS provider round-trip, authenticated production activation and tenant-denial checks, real provider billing/webhook verification, live agent-provider execution, and the full route/page/mock/accessibility/scale audit.

## Follow-up — Gemini credential handling and embedding compatibility (2026-10-24)

**Status:** Gemini code changes are locally verified and committed/pushed below; production rollout is pending observation.

- Source inspection found five Gemini API calls that placed `GEMINI_API_KEY` in URL query strings: the model adapter, SkillOS Assistant, User Guide Assistant, model-intelligence sync, and knowledge embeddings. Google documents `x-goog-api-key` as the REST authentication header. The query form could expose credentials in URL logs and traces. [Gemini API reference](https://ai.google.dev/api/) [Gemini API keys](https://ai.google.dev/gemini-api/docs/api-key)
- All five call paths now use a shared request constructor that restricts requests to the Google Generative Language HTTPS origin, rejects `key` query parameters, and sends the key in `x-goog-api-key`. Added request-shape tests and adapter, assistant-stream, embedding, and model-sync regression coverage.
- The previous embedding endpoint used `text-embedding-004`, which Google shut down on **January 14, 2026**. It now uses the documented `gemini-embedding-001` model, with 256 dimensions to match the app’s local vector size and `RETRIEVAL_QUERY` / `RETRIEVAL_DOCUMENT` task types. Google currently lists `gemini-embedding-001` as stable and recommends `gemini-embedding-2` as its successor; changing to embedding-2 would require explicit model-space migration and is not included here. [Gemini deprecations](https://ai.google.dev/gemini-api/docs/deprecations/) [Gemini embeddings](https://ai.google.dev/gemini-api/docs/embeddings)
- Embedding generation now returns the actual model that produced the vector, including OpenAI, Gemini, or local fallback. Persistence tags vectors with that actual model, and retrieval assigns zero semantic similarity when the query and document model spaces differ rather than comparing incompatible vectors. Legacy vectors with the former incorrect Gemini label use lexical and authority ranking until they are re-ingested; retrieval does not issue one provider request per stale candidate on each search.
- Unconfigured providers no longer publish hard-coded sample model IDs; they report an empty live model list until provider discovery succeeds.
- The full platform suite passed **972/980 tests**, with **8 skipped** and no failures; the SDK suite passed **32/32**. After the final stale-vector quota guard, the affected assistant/adapter/embedding suite passed **41/41**, `npx tsc --noEmit` passed, full ESLint passed, targeted changed-file ESLint passed, and `npm run build:local` generated **116/116** pages successfully. Static search found no remaining live Gemini key-in-URL calls; its only `?key=` match is the intentional negative security test. No Gemini API request or production credential was used.
- The retrieval change leaves stale or corrupt embeddings on lexical and authority ranking until their source documents are re-ingested. This avoids up to 100 repeated provider embedding calls per query, but old rows do not regain semantic ranking until re-ingestion. No existing knowledge document was modified in Neon.

## Follow-up — Gemini batch pushed and public production recheck (2026-10-24)

- Commit `0d24763` (`fix(gemini): secure credentials and embedding compatibility`) was pushed to `main` and `origin/main`. The earlier Anthropic compatibility fix is in its parent commit `1e3fae0`.
- After the push, production `GET /api/mcp` with `Accept: application/json` returned **200**, `status=ok`, `stateless-streamable-http`, **49 tools**, and **54 skills**. An initial GET explicitly advertising `text/event-stream` returned **405**, as this stateless route only streams through POST; the JSON discovery request is the applicable discovery check.
- Production `OPTIONS /api/mcp` from `https://chatgpt.com` returned **204**, allowed that origin and POST, and did not grant cookie credentials. This confirms public preflight behavior, not an authenticated Gemini call.
- Production `GET /api/health` returned **207 degraded** with database and skill catalog operational and CAS storage `not_configured`; CAS is still the public health blocker. No CAS provider round-trip, provider key, deployment dashboard, or production data was changed. The live endpoint response does not identify the deployed commit, so do not treat this probe as proof that Vercel has deployed `0d24763`.
- Final local verification for this batch: full platform suite **972 passed, 0 failed, 8 skipped**; SDK suite **32/32**; focused final assistant/adapter/embedding tests **41/41**; full ESLint, changed-file ESLint, `npx tsc --noEmit`, and `npm run build:local` passed. The build generated **116/116** pages. No Gemini request was sent to Google.

## Follow-up — seed and exercise the operational connector catalog (2026-10-24)

**Status:** The connector catalog migration is applied to the builder-designated temporary Neon database and verified through the public production routes. Code and report were committed and pushed as `69f3661`.

- Before the change, production `GET /api/connectors` returned HTTP **200** with **0** catalog entries, even though connector storage and provider probes already existed. This made the catalog look like an empty feature.
- Added migration `20261024201800_seed_operational_connector_catalog`. It inserts six known credential-storage/provider-check paths: GitHub, Slack, Resend, PostgreSQL, Supabase, and Neon. Inserts use `ON CONFLICT DO NOTHING`, preserving any pre-existing row. OAuth and payment connectors without a corresponding implemented provider flow remain outside this active catalog.
- Confirmed `.env` and `.env.local` both resolved to the builder-designated temporary Neon project (`ep-square-poetry-azvjppw3`, database `neondb`) before applying the migration. Prisma reported exactly this migration pending; `migrate deploy` applied it, and `migrate status` then reported the schema up to date with **35 migrations**.
- Afterward, production `GET /api/connectors` returned **200** and six active catalog rows. Production `/connectors` returned **200**, showed all six names and **6 Credential Setup Paths**, and emitted no connector-encryption-key warning. This verifies the deployed reader and the temporary DB's catalog contents; the response does not identify a Vercel commit.
- Ran a production connector-storage E2E with a uniquely generated synthetic user, full-scope synthetic API key, and a deliberately invalid dummy GitHub credential. Saving returned **200**; the row used the versioned encrypted format and did not contain the literal dummy credential; owner-scoped status returned **200** without secret material; the live GitHub probe returned the expected **400 `PROVIDER_REJECTED`**; revocation returned **200**. The test then deleted the exact synthetic rows and confirmed the user, API key, and user-connector counts were all **0**; the removed key received **401** afterward. No existing account or provider credential was read or changed, and the dummy credential produced no provider-side mutation.
- This proves encrypted credential storage, metadata privacy, provider rejection handling, revocation, and cleanup on the production HTTP path. It does not prove success with a real GitHub/Slack/Resend/database credential, Slack delivery, GitHub event processing, or CAS storage. Those require user-owned provider credentials or CAS object-store configuration.

## Follow-up — changelog link probe and CLI documentation correction (2026-10-24)

- Rechecked the reported “View details” skill updates on production. Legacy marketplace skill URLs for Agentic Orchestrator and Judgment Engine returned **200** after route resolution, as did their canonical `/skills/<name>` pages. No reproducible 404 remained for those examples. The legacy route falls back to `/skills` when a referenced record has been removed, rather than leaving the user on a stale detail URL.
- Audited the published CLI implementation against its website reference. The reference incorrectly claimed that `connect` launches OAuth, listed providers absent from the live catalog, showed invented connected-account output, described `doctor` as listing tool response times, showed a fixed tool count, and printed an outdated CLI version. The source actually prints a dashboard setup URL, calls owner-scoped test/revoke APIs, and checks local client detection plus an MCP stdio handshake.
- The page also called itself a complete command reference while omitting `init`, `help`, `activate`, and `validate-deployment`; those implemented commands are now documented with their actual options and limits.
- Updated CLI help/reference copy to describe the shipped behavior and dynamic catalog; removed fixed sample skill/account/tool/version values. Clarified that HTTP/SSE server mode requires runtime files from a repository checkout and is not bundled in the published CLI package. Updated package metadata wording.
- Added the existing connector command tests to the CLI package’s normal `npm test` script; they were previously omitted.
- Verification: CLI `npm test` passed **41 tests** (5 DCS tests plus 36 CLI tests), `npm run build` passed, platform ESLint for the CLI docs page passed, platform `npx tsc --noEmit` passed, and `git diff --check` passed. The live route probes verify the reported examples, not every current or future update reference.

## Follow-up — fail-closed skill activation eligibility (2026-10-24 20:50 UTC)

**Status:** The shared activation gate is implemented and verified by route tests and an in-process endpoint check against the builder-designated temporary Neon database. The public Vercel deployment has not yet been confirmed to contain this change.

### Finding and policy

- `/api/mcp` queried only rows already filtered to `featureFlag=true` and `status != deprecated`. A disabled row could therefore look absent, allowing a previously cached packaged registry artifact to be used as fallback. It also allowed `draft` rows.
- `/api/mcp/activate` looked up the skill access level without enforcing `featureFlag` or publication status.
- Both routes now use one resolver. A matching database row is authoritative: disabled, draft, deprecated, malformed, or ambiguous rows deny activation and never fall back. Database lookup errors also deny.
- With no matching database row, fallback requires a packaged artifact from the verified registry, explicit `stable` or `experimental` frontmatter, valid name/version/tier/access metadata, substantive content, and a matching content SHA-256. The two existing Tier-0 `access_level: core` artifacts retain their established `ordinary` entitlement meaning; unknown access labels deny.
- Existing API-key/OAuth authorization, allowlists, and entitlement checks remain in place. Eligibility is resolved before quota reservation or activation telemetry.

### Changes

- Added `platform/src/lib/skill-activation-eligibility.ts` and focused unit coverage.
- Updated both activation routes to query all matching rows (including disabled or malformed rows) before resolving the verified artifact.
- Added endpoint regression tests for disabled, draft, deprecated, missing, unknown, and malformed metadata, invalid credentials, successful registry fallback, quota reservation, and activation side effects across both routes.
- Added the new activation tests to the normal `test:mcp` command.
- No schema migration or persistent catalog change was made.

### Verification

- Before the fix, the new stale-cache endpoint regression cases reproduced successful activation/content disclosure and failed. After the fix, `npm run test:mcp` passed: **35 route/helper tests**, plus **32/32 SDK checks**; no failures.
- `npm run test:registry-artifacts` passed the 54-skill integrity check, 65-file registry mirror check, and all 3 skill-reader tests (plus 2 registry mirror tests).
- `npx tsc --noEmit`, ESLint on all changed TypeScript files, and `git diff --check` passed. `npm run build:local` completed successfully and generated **116/116** pages.
- The repository's development guard blocked an initial Neon probe before it made a database write. The probe was rerun with `NODE_ENV=production` and an explicit guard for temporary project `ep-square-poetry-azvjppw3` / `neondb`. A unique temporary disabled skill, registry fixture, API key, and user were created solely for the check. Both in-process endpoint handlers returned HTTP **404** / `SKILL_NOT_FOUND`, exposed no skill content, and left **0** quota rows, **0** activation rows, and activation count **0**. Cleanup verification found **0** synthetic skills, keys, users, quota rows, and activation rows; no cleanup errors. The temporary registry file was removed and the integrity manifest restored.
- This verifies the changed local handlers against the actual temporary Neon database and real artifact-verification path. It does not prove that Vercel has deployed this commit or that the previously reported production owner-key 403 has no separate authorization or entitlement cause. Recheck authenticated activation after deployment with a fresh key.
- CAS storage remains unconfigured and continues to be a separate production health degradation; this batch did not add an object-store key or change CAS configuration.

## Follow-up — branch reconciliation and stale readiness claims (2026-10-24 20:56 UTC)

**Status:** Read-only production probes completed; readiness documentation corrected on `codex/readiness-release`. No production settings or database records were changed.

### Branch and worktree reconciliation

- `main` and `origin/main` were aligned at `eef296d`. The local `codex/readiness-release` branch was fast-forwarded from `64f6efd` to `eef296d` to continue review on a readiness branch.
- All inspected local and remote `codex/*` branch tips, including the Streamable HTTP workflow branch and the attached PR #3 head (`83bcbdf`), are ancestors of `main`; no unique branch commits remain to merge.
- The two archived managed worktree records (`readiness-build-check` and `turbopack-build-check`) could not be restored because their saved snapshots are missing. The live worktree list contains only `C:\Dev\SkillOS`; no uncommitted or worktree-only changes were available to merge. Their unavailable snapshots are not evidence that changes are missing from `main`.

### Current read-only production check

- At `2026-10-24T20:56:47Z`, public `/api/health` returned HTTP **207**: database and skill catalog operational, circuit breaker closed, `casStorage=not_configured`; CAS was the only degraded service.
- At the same timestamp, public `/api/mcp` returned HTTP **200**, advertised `stateless-streamable-http`, and reported **49** registered tools. This is discovery evidence, not execution or tenant-isolation evidence.
- A prior authenticated production skill activation succeeded at `20:52:18 GMT`; the deployed source SHA was not identified, so that result does not prove that `eef296d` is live.
- GitHub's unauthenticated deployments API was rate-limited and `gh` is unavailable in this environment. Vercel's deployed commit remains unverified.

### Readiness guide correction

- Current source implements agent response checkpoint/resume, database-backed assistant feedback, persistent quota-warning preferences, and PDF invoice generation; `platform/DEPLOYMENT_READINESS.md` still described several of them as unavailable. The guide now distinguishes implemented behavior from unverified provider checks and does not claim that feedback persistence means human review or that a PDF route proves provider billing is live.
- The guide now records the current CAS-only public health degradation and labels the October 22 checkpoint as historical. The quota-preference Neon integration test is opt-in and was not recorded as run; agent checkpoint and assistant-feedback temporary-Neon checks are recorded separately.
- `git diff --check` passed for the documentation changes. No source code, migrations, production settings, or database rows changed in this follow-up.

## Follow-up — activation-gate acceptance and real-database verification (2026-10-25)

**Status:** The existing shared activation gate was verified against the approved acceptance criteria. Added a disposable local-PostgreSQL route-handler test and wired it into `npm run test:mcp`. No temporary Neon or production data/settings were changed.

- Both `/api/mcp` `activate_skill` and `/api/mcp/activate` use the same resolver. It treats a matching database row as authoritative, blocks disabled, draft, deprecated, malformed, and ambiguous rows, and only uses the packaged-registry fallback when there is no matching row and the artifact passes publication, source, and digest checks. Existing authorization, skill allowlists, and entitlement checks remain ahead of quota reservation.
- Existing helper and route regression tests cover the blocked states, no-row fallback, invalid credentials, no skill content on denial, and zero quota reservations. Those route tests use mocked Prisma delegates.
- Added `platform/src/app/api/mcp/activation-gate.database.integration.test.ts`. It invokes both real Next route handlers with actual Prisma and PostgreSQL, primes the packaged-skill cache before adding a disabled database row, then checks disabled/draft/deprecated/malformed denial, write-only authorization denial, free-plan premium-skill denial, and registry-only success. Denials leave zero quota and activation records; each successful fallback reserves one quota unit and records one activation.
- Added `platform/scripts/test-mcp-activation-gate-db.ps1`; `npm run test:mcp` now creates a uniquely named loopback-only test database, applies the checked-in migrations, runs the database-backed route test, and drops that database in a `finally` block. This is a real database and route-handler check, but it runs in-process rather than through a deployed HTTP server.
- Verification on 2026-10-25: `npm run test:mcp` passed the 32 SDK checks, 35 existing MCP/helper/route tests, and the new PostgreSQL route-handler test; `npx tsc --noEmit`, ESLint on the new TypeScript test, and `git diff --check` passed. The disposable database was removed after the run.
- This does not prove the current production deployment contains the gate, nor does it recheck the temporary Neon database or the live authenticated MCP path. Those remain separate release checks after the readiness branch is reviewed and deployed.

## Follow-up — modern MCP protocol compatibility (2026-10-25)

**Status:** Implemented and verified locally on `main`; not pushed or deployed.

### Gap and decision

- `/api/mcp` accepted only the `2025-03-26` initialize handshake and returned
  that single protocol version. The current official MCP TypeScript SDK docs
  describe `2026-07-28` as a separate stateless protocol era with
  `server/discover`, per-request metadata, and modern routing headers.
- Kept the old route intact for existing clients and workflow code. Added an
  official SDK v2 modern handler for the modern protocol and adapted its tool
  calls into the existing business/authentication dispatcher. This avoids
  maintaining two copies of 49 tools and their policies.
- Origins are checked before either protocol handler. The SDK itself does not
  validate authorization tokens or origins; the existing dispatcher continues
  to validate bearer/session identity, workflow owner and scope, tool access,
  entitlement, and quota. Modern CORS preflight now permits `Mcp-Method` and
  `Mcp-Name` while keeping cookie credentials limited to configured origins.
- Added exact dependency pins for `@modelcontextprotocol/server@2.4.0` and
  `@modelcontextprotocol/client@2.4.0`. No schema migration or hosted database
  write was necessary for this change.

### Files changed

- `platform/src/lib/mcp-protocol.ts` records both protocol versions.
- `platform/src/lib/mcp-modern-http.ts` builds the modern official SDK handler
  from the existing tool definitions.
- `platform/src/app/api/mcp/route.ts` classifies and serves modern requests,
  adapts tool calls to the shared dispatcher, and updates CORS headers.
- `platform/src/app/api/mcp/route.streamable.test.ts` checks modern negotiation,
  49-tool listing, a live in-process tool call, argument validation, and header
  mismatch denial; the existing legacy SDK checks remain.
- `platform/src/app/api/mcp/activation-gate.database.integration.test.ts`
  extends the real PostgreSQL gate test to cover modern MCP in addition to the
  legacy MCP and direct activation routes.
- `platform/package.json` and `platform/package-lock.json` pin official MCP v2
  server/client packages. MCP docs and the deployment readiness guide now
  describe both protocol eras and separate local from production evidence.

### Verification

- Official MCP modern client negotiation and tool checks passed; existing
  legacy handshake tests passed.
- `npm run test:mcp`: 32 SDK checks, 37 MCP/helper/route tests, and 1 real
  PostgreSQL test passed. The PostgreSQL test used a uniquely named disposable
  loopback database; the test script removed it after the run. No Neon or
  production database was used.
- `npx tsc --noEmit`, ESLint on changed files, `npm run build:local`
  (116/116 generated pages), and `git diff --check` passed.
- npm install reported zero vulnerabilities for the installed dependency tree
  during the install operations; this is not a substitute for a future
  production lockfile audit.

### Remaining evidence and next steps

- The production deployment still needs a verified SHA and authenticated
  modern/legacy `server/discover`, `tools/list`, `system_health`, and activation
  checks, including wrong-owner and wrong-tenant denials.
- CAS storage remains the known provider-configuration health degradation.
  Billing provider round trips, agent-provider execution, and the wider
  all-pages/API/mock/duplicate/accessibility/scale audit remain open.
- No temporary Neon or original production database changes, Vercel settings,
  push, or deployment were made for this protocol implementation.

## Current database target read-only check — 2026-10-25

- `npx prisma migrate status` against the repository-loaded `.env` target
  reported all **35** checked-in migrations applied and the schema up to date.
- A read-only Prisma count on that same target reported **54** skill rows, **54**
  published skill rows (`featureFlag=true` and status not deprecated), and **6**
  connector catalog rows. This disproves an empty catalog for the current local
  environment target; it does not identify the target as the future reset Neon
  database or prove the public deployment uses it.
- No row, migration, provider setting, or deployment was changed by this check.
- Local source was compiled and exercised; this continuation must be committed
  on `main` before the local-main changes are complete. The global project
  release-readiness goal remains active.

## Follow-up — MCP evaluation execution and schema truthfulness (2026-10-25)

**Status:** Implemented and locally verified on `main`; not deployed or run against a hosted provider from this batch.

- The MCP `skill_evaluate` tool no longer returns a permanent “not started” response. It now calls the shared evaluation service used by the authenticated admin evaluation route.
- The shared path requires an active database skill, a matching verified packaged artifact, a configured Anthropic or OpenAI provider, bounded `k` (3–5), validated case inputs, and durable evidence storage before reporting success. Database and artifact checks happen before the provider call and evidence write. Results are evidence only; they do not publish, approve, or certify a skill.
- MCP evaluation requires a `platform_owner` or `admin` caller and an admin-capable scope (`full`, `admin`, or `mcp:admin`). MCP returns a privacy-minimized summary and reports admin-audit-log availability separately; raw trial output is not returned through the tool.
- Evaluation receipts now record the provider-returned model identifier. Provider failures use `unresolved` rather than claiming the configured alias, and no simulated provider is used by the production path.
- The MCP schema exporter now parses the typed tool declaration, concatenated descriptions, and template literals. `docs/mcp-tools-schema.json` was regenerated from **45** stale entries to the **49** registered tools, including workflow approval/status, pause/terminate, policy, conformance, and the implemented evaluation description.

### Verification evidence

- `npm run test:all`: **1,018 tests, 1,009 passed, 0 failed, 9 skipped**; SDK suite **32/32**.
- Focused evaluation tests: **7 passed, 0 failed**.
- `npm run test:mcp`: SDK **32/32**, MCP/helper/route cases **37 passed**, and one disposable PostgreSQL route integration test passed; the disposable database was removed in the script cleanup.
- `npx tsc --noEmit`, changed-file ESLint, MCP inventory validation, schema export, and `git diff --check` passed.

### Remaining boundary

No production MCP evaluation call was made in this batch because it would require a live provider key and would incur provider usage. The hosted deployment still needs authenticated modern/legacy tool checks, wrong-owner/tenant denials, and CAS configuration verification. This local evidence does not upgrade those production claims.

## Current MCP gate and public status recheck — 2026-10-25 04:43 EAT

The approved fail-closed activation acceptance matrix was rerun from the current
`main` checkout. `npm run test:mcp` passed the 49-tool inventory, SDK checks
(32/32), MCP/helper/route checks (37/37), and the disposable PostgreSQL route
check (1/1). The real database check exercised legacy MCP, modern MCP, and the
direct activation route against a uniquely created loopback database, applied
all 35 migrations, and removed that database in its cleanup path. Blocked,
malformed, unauthorized, and plan-denied requests returned no skill content and
left no quota or activation rows; verified registry-only requests reserved one
quota unit and recorded one activation. No temporary Neon or production rows
were written by this rerun.

The repository remains clean on local `main` at `46f9b8b`, 13 commits ahead of
`origin/main`. The named `codex/*` branch tips are ancestors of `main`, and the
only checkout is the main worktree; there is no unmerged worktree implementation
to copy.

The current temporary-Neon read-only snapshot contains **54** skills, all with
`status=stable`, `featureFlag=true`, and ordinary or premium access metadata;
`npx prisma migrate status` reports all **35** migrations applied. It contains
no `UpdateEvent` or `ChangelogEntry` rows, so the empty updates panel is a
truthful data state. A stale changelog event reference would still lead to a
404 detail page until its corresponding public changelog row exists; this is a
data-publication issue, not evidence that the MCP route is unavailable.

Fresh public read-only probes at approximately **2026-10-25T01:43:42Z**:

- `/api/mcp`: HTTP **200**, `stateless-streamable-http`, **49** tools, **54**
  advertised skills, and protocol support for `2026-07-28` and `2025-03-26`.
- `/api/skills`: HTTP **200**, **52** anonymous metadata rows (premium and
  hidden records are filtered from the anonymous response).
- `/changelog`: HTTP **200**.
- `/api/health`: HTTP **207** with database, registry, and skill catalog
  connected; `degradedServices=["cas-storage"]` and
  `casStorage="not_configured"` remain the only public degradation.

This recheck does not claim an authenticated production activation, wrong-tenant
denial, provider execution, durable CAS round trip, or a deployed commit SHA.
Those remain the explicit release gates after CAS credentials and deployment
verification are available.

## Model provenance claims hardened — 2026-10-25

- Removed the fabricated built-in provider/model manifests. Independent provider
  manifests and trusted verification keys are not configured, so provenance
  lookup now always reports unverified and the certified-model list is empty.
- Disabled caller-metadata self-certification and batch anchoring. Both fail
  before signing-key access or CAS writes; batch checkpoint verification cannot
  return a trusted result. Embedded-key signature checks are documented as
  integrity checks only, not proof of provider identity, weights, lineage, or a
  watermark.
- The public model-provenance endpoint remains deliberately unavailable (503)
  until independent evidence and trusted verification keys are configured.
- Focused library and endpoint tests passed **7/7**; TypeScript, changed-file
  ESLint, and `git diff --check` passed. The broader truthfulness suite passed
  **47**, failed **0**, and skipped **1** optional real-Redis test.
- An independent reviewer inspected the diff and independently reran the
  focused suite: **7 passed, 0 failed**, with no remaining promotion path found
  in the reviewed module. No production setting, deployment, or database was
  changed for this hardening.

## Cross-package runtime and public MCP recheck — 2026-10-25

- Public production `/api/health` returned **207 degraded** at
  `2026-10-25T15:11:07Z`; the response identifies only CAS storage as
  `not_configured`. Production `/api/mcp` discovery returned **200**, 49 tools,
  and 54 skills. A real Streamable HTTP client then called the public,
  read-only `list_skills` tool successfully (1,317-character result containing
  the expected Software Architect match). This does not verify authenticated
  activation, tenant isolation, or other write-capable tools.
- Production discovery still describes `skill_evaluate` as unavailable, while
  local `main` contains the real-provider evaluation handler. This is evidence
  of deployment drift; the deployed commit SHA and hosted evaluation remain
  unverified.
- CLI: build passed and **36 tests passed**. Runtime: build passed; registry
  integrity and the **65-file** mirror check passed; **68 runtime tests passed**.
- A read-only source audit found that `pqc-threshold-frost.ts` has no
  application callers, but its verifier returned `valid: true` for a runtime
  input with a correct payload hash, two claimed indices, and a forged
  placeholder threshold signature. The module is not reachable through a
  production route found by repository search. Disabling its simulated
  ceremony/signature paths is awaiting the builder's explicit security-control
  checkpoint; no code or data was changed for this finding.
- No deployment, push, or production configuration change was made.

## Changelog update links and read-state trace — 2026-10-25

- The marketplace tooltip builds skill links as `/skills/{skillName}`. The
  production path `/skills/agentic_orchestrator` returned **200**; the
  historical `/marketplace/skills/agentic_orchestrator` route returns a
  redirect to the canonical skill page. The specific screenshot link does not
  reproduce a production 404 now. The local `localhost:3000` instance was not
  running, so the original local click was not replayed.
- Source tracing confirms manual changelog creation and public visibility
  changes publish `UpdateEvent` rows in the same database transaction; the
  authenticated section-updates endpoint reads those events and per-user read
  state. Both `/api/user/mark-viewed` and `/api/user/section-views` mark matching
  update events read. RSS remains a release-ledger feed backed by public
  `ChangelogEntry` rows; it is a separate feed from the user-specific updates
  panel.
- Verification: `npm run test:changelog` passed **12/12**; publisher,
  marketplace-link, and read-state unit tests passed **13/13**. Production has
  zero changelog and update-event rows in the current database snapshot, so the
  empty production feed is consistent with stored data. An authenticated
  production section-updates request was not made.

## Agent Passport false-positive and ownership findings — 2026-10-25

- A direct local runtime probe of `verifyThresholdSignature` returned
  `valid: true` for a forged placeholder signature when only the payload hash
  and two claimed participant indices matched. Repository search found no
  application callers of this module; it is nevertheless unsafe to expose as
  a cryptographic verification API.
- `mpc-key-ceremony.ts` labels toy Mersenne-field/hash logic as a DKG ceremony;
  its Feldman check returns true from structural hash lengths rather than the
  Feldman equation, and its aggregate public key is XOR of commitments. No
  application caller was found.
- An anonymous production GET to `/api/agent-passport/anomaly-sentry` with a
  fresh synthetic ID returned HTTP **200**, `isAnomalous=false`, score `0`, and
  `recommendedAction=ALLOW`. The route's source accepts telemetry POSTs and
  returns evaluations without session or owner checks. Its state is a
  process-local map, so serverless instances do not share durable activity;
  no application caller was found. The global proxy rate limit is best effort
  per warm process (60 requests per minute per observed IP), not durable or
  owner authorization.
- These findings can produce security claims without cryptographic or
  owner-scoped evidence. After the builder's approval, DKG creation now throws
  before transport/key-share side effects and transcript verification always
  fails closed. The in-memory transport is labeled test-only and non-secure.
  The anomaly route was subsequently implemented as described below. The
  separate threshold-signature verifier remains untouched pending its own
  security-control checkpoint.
- DKG-focused tests passed **3/3** after the independent review; the expanded
  truthfulness suite passed **55**, failed **0**, and skipped **1** optional
  Redis test. TypeScript and changed-file ESLint passed. The independent review
  confirmed no application callers and no successful self-signed path.

## Anomaly sentry made owner-scoped and data-backed — 2026-10-25

- Replaced the process-local telemetry map and hard-coded baseline with a
  parameterized query over persisted `AgentExecution` rows. Outcome rates use
  `completedAt` and `success`/`failed`; the burst baseline counts all starts,
  including paused or terminated runs. No schema migration or provider key is
  required.
- `GET /api/agent-passport/anomaly-sentry` now requires a signed-in owner or
  joined organization member with access to an active agent seat. Inaccessible
  seat IDs return 404 before execution history is queried. Query and auth-store
  failures return sanitized 503 responses with request IDs and structured,
  non-PII error metadata.
- No baseline returns `INSUFFICIENT_DATA` with `isAnomalous: null`. Available
  history is checked only for execution bursts and recent failure-rate spikes;
  the response names that limited scope and explicitly says containment was
  not applied. A signal recommends manual review, never an automatic kill or
  quarantine action. `POST` now returns 405 without reading the body or
  accepting caller-supplied telemetry.
- Added unit/route regression coverage and an opt-in persisted-database
  integration test. The local Docker run created and removed its disposable
  user, seat, and execution rows; it verified the owner result and an outsider
  404 before history access. No Neon or production rows/configuration changed.
- Verification: `npm run test:anomaly-sentry` passed **13/13**;
  `npm run test:governance-expansion` passed **151/151**; the stable
  `npm run test:all` run passed **1,032**, failed **0**, and skipped **10**;
  the separate SDK suite passed **32/32**. `tsc --noEmit`, changed-file ESLint,
  `git diff --check`, and the local production build passed. The first broad
  run overlapped edits made in response to review and failed two anomaly burst
  assertions; the final stable
  rerun passed all tests.
- An independent read-only review found no authorization, tenant-isolation,
  SQL-parameterization, or false-safe blocker. The assessment thresholds are
  rule-based and have not been calibrated against production distributions.
  The aggregate query uses the existing per-agent index prefix but there are no
  `(agentId, startedAt)` or `(agentId, completedAt)` indexes, so scan cost can
  grow with one agent's history. Review `EXPLAIN` and consider an additive
  index migration before high-volume usage; this cost has not been measured.
- Repository search found no current UI/API client for the endpoint. This
  change makes the API truthful and owner-scoped; it does not add an anomaly
  panel to the agent UI. The route has not been deployed or live-tested in
  production. The production health/MCP status is unaffected by this local
  commit.
