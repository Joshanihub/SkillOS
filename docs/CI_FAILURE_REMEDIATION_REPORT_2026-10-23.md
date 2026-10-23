# SkillOS CI Failure Remediation Report

**Status:** CI remediation implemented locally; targeted checks passed; full GitHub Actions run remains pending. The temporary Neon migration chain was applied later after explicit builder approval.
**Owner:** SkillOS builder
**Date:** 2026-10-23
**Version:** 1.0

**Current state as of the follow-up below:** all 32 Prisma migrations are applied to the approved temporary Neon database; read-only verification found 54 skill rows and the expected trustee status transition (one pending, zero active). The migration was explicitly approved by the builder. The application changes are not yet merged or deployed. The full authenticated 54-skill sweep and GitHub Actions runs remain unverified.

## Executive summary

The CI definitions had concrete transport and fixture defects: one MCP test used stdio without a stdio server, the activation sweep imported a nonexistent module, and registry reconciliation queried an API without starting the platform or importing registry rows. The workflows now use the actual Streamable HTTP endpoint, isolated PostgreSQL services, migrations, a registry sync, an application server, explicit readiness checks, and exact registry reconciliation.

The work also found that each activation was recorded both immediately and by the telemetry batch with different IDs. Both writes now use the same UUID, allowing the batch insert’s existing duplicate protection to keep one event. A live, authenticated activation through the local production build returned an artifact proof and persisted exactly one activation event.

**This is not a claim that all production systems are healthy.** Local health is currently degraded because CAS storage is unavailable, and intermittent connections to the temporary Neon pooler interrupted the full 54-skill sweep. The focused activation check passed after a transient database connection failure. GitHub Actions has not been run against these local changes.

## What the diagnosis got right, and what it mislocated

- The cold-agent workflow used `StdioClientTransport` without starting a stdio MCP server. SkillOS serves MCP over HTTP.
- A reference to nonexistent `src/lib/skill-activation.js` was in the activation-sweep job, not the cold-agent job. The activation handler is implemented in `/api/mcp`; the conformance test now calls it through the running MCP HTTP endpoint.
- The activation sweep depended on the cold-agent job, so a cold-agent failure skipped the sweep.
- Registry reconciliation did not start the platform, migrate or seed its database, or sync packaged skills. Its old failure could report an API count of zero as though that represented a real catalog.
- Platform Evidence’s Linux registry job called the Windows PowerShell wrapper and did not provision its database. The build gate also lacked `DIRECT_URL`.
- The pasted diagnosis’s claim that `execSync` failed to inherit environment variables was not established by the inspected source: child processes inherit `process.env` by default. The concrete defects were the invalid module/transport setup, missing job fixtures, and the missing direct database URL in the build gate.

No GitHub Actions logs were retrieved, so these are code-level root causes, not claims about a particular remote run’s log output.

## Changes implemented

### Nightly conformance workflow

- Cold-agent, activation-sweep, and registry-reconciliation jobs are independent. Each provisions its own PostgreSQL 16 service, generates Prisma Client, applies migrations with both `DATABASE_URL` and `DIRECT_URL`, and starts the production build where required.
- Cold-agent uses the MCP SDK’s Streamable HTTP transport. It checks tool discovery, public skill search, database and registry activation prerequisites, and denial of unauthenticated activation.
- Activation sweep creates a short-lived enterprise test principal and key without printing the key. It activates packaged skills through the real MCP route and checks artifact SHA-256 evidence. Requests have a 60-second limit, the whole sweep has a 15-minute limit, progress is logged, and cleanup runs with `if: always()`.
- The activation sweep waits for telemetry to drain and checks that each successful activation persisted exactly one event.
- Registry reconciliation now runs after migration, registry import, application build, and explicit service-readiness checks. It compares exact packaged, database, and public API skill-name sets.
- Readiness checks no longer treat any HTTP 2xx as proof of health. They require operational database, available registry, and available public catalog fields. They report CAS status separately; they do not call the platform fully healthy when CAS is unavailable.

### Registry import and CI evidence

- Registry sync validates available manifests before writes, fails closed on an empty/invalid import, performs atomic upserts, verifies the persisted row count, and maps languages and platforms to their matching database fields.
- Platform Evidence provisions PostgreSQL for registry compliance, runs Prisma generation and migration, and invokes `npx tsx scripts/sync-registry.ts` directly on Ubuntu.
- The build gate now provides `DIRECT_URL`.
- The old mutation block could pass without proving that a mutation was detected. It was replaced with focused policy mutation probes that require a passing baseline, an exact mutation target, source restoration, and red tests when the policy is broken.

### Activation event deduplication

`recordActivationSideEffects` now creates one UUID and passes it to both the immediate `SkillActivation` insert and the buffered telemetry event. The existing telemetry `createMany(..., skipDuplicates: true)` makes the second persistence path idempotent. A regression test checks that an immediate insert and the telemetry batch with the same ID leave one event.

## Verification evidence

**Executed and passed locally:**

- `npm run build` against the disposable loopback PostgreSQL test database: production compilation, TypeScript, static generation of 116 pages, and route output completed successfully. This build did not connect to temporary Neon.
- `npx tsc --noEmit` and ESLint on changed files.
- YAML parse: `nightly-conformance.yml` valid with 4 jobs; `platform-evidence.yml` valid with 7 jobs.
- MCP route and telemetry tests: 5 passed, 0 failed. Coverage includes Streamable HTTP handshake, workflow tenant/skill authorization, and activation-event deduplication.
- Cold-agent conformance against the local production build: passed tool discovery, public search, activation-prerequisite health, and unauthenticated activation denial.
- Readiness probe passed for database, packaged registry, and public catalog. The same response reported overall `degraded` with `cas-storage` unavailable; this suite does not exercise cloud CAS storage.
- Authenticated one-skill activation through Streamable HTTP returned artifact proof and persisted exactly one event. The test event, quota row, and test principal were then removed.
- Registry reconciliation passed: 54 packaged skills, 54 database rows, and 52 ordinary skills in the public API.
- Temporary database readback after cleanup: zero `nightly-conformance` test users, zero matching activation events, zero matching quota rows, and 54 skill rows.
- Focused mutation probes: 4/4 policy mutations detected; `git diff --check` passed with Git's CRLF-normalization warnings.

**Re-run during the report review on 2026-10-23:**

- `npm run test:grounding`: 10 passed, 0 failed.
- `node --import tsx --import ./scripts/register-server-only-test.cjs --test src/app/api/mcp/route.streamable.test.ts src/lib/telemetry/activation-stream.test.ts`: 5 passed, 0 failed.
- `node scripts/conformance/mutation-probes.mjs`: all 4 mutations were killed by passing baseline tests; the script restored each modified source file.
- `npx prisma validate`: schema valid.
- `npx prisma migrate deploy`: all 32 migrations applied to a new loopback-only PostgreSQL database. This verifies the migration chain on a clean database, not compatibility with existing rows on the temporary Neon branch.
- Both GitHub workflow YAML files parsed successfully: nightly conformance has 4 jobs and platform evidence has 7 jobs.
- ESLint passed on the changed conformance clients, MCP route, and activation telemetry module.
- `npm run test:durable-governance:e2e`: 1 passed, 0 failed on the disposable loopback PostgreSQL database. The integration case also verifies that an active emergency order prevents agent queue creation.
- `npx tsc --noEmit`: passed after adding the pre-queue emergency-control check to direct agent execution.
- ESLint passed on `agent-coordinator.ts`, the organization execution route, MCP route, and durable-governance integration test.

**Runner note:** The first direct `tsx --test` invocation omitted the repository's `server-only` test loader and failed during test bootstrap. Re-running with `register-server-only-test.cjs`, the project's test setup, passed all 5 MCP/telemetry tests.

**Not verified at report creation:**

- The complete 54-skill authenticated sweep did not finish against temporary Neon. Earlier attempts were interrupted by intermittent pooler connection errors and request timeouts; the per-call limit has since been aligned with the SDK’s 60-second default, and a one-skill retry passed. The 54-skill sweep remains enabled in the workflow but its remote run is pending.
- Neither GitHub Actions workflow was dispatched against this unpushed working tree.
- No production-domain probe, production database change, deployment, push, or merge was made.

## Database and release decisions at report creation

- The temporary Neon branch is the authorized production-like target for local data-backed checks. The skill catalog was imported there; the previously empty catalog reflected missing database rows, not an empty packaged registry.
- The preexisting account, subscription, API key, trustee, and other user data were preserved. Only synthetic conformance records were created and cleaned up.
- Eleven schema migrations remain pending on the temporary database as of the last read-only inspection. They were not applied: the trustee migration changes the existing active trustee to pending verification. Applying that security-state change requires explicit review and approval.
- The reset-bound production database and production domain were not changed.
- At report creation, the then-current worktree changes had been committed locally per the builder's request. Later trustee-consensus changes are tracked in the follow-up below.

## Remaining work after report creation

1. Run the two updated workflows on GitHub after these changes are pushed, then inspect uploaded evidence rather than treating the workflow definition itself as proof.
2. Re-run the full authenticated 54-skill sweep when the temporary Neon pooler is stable; require 54 artifact proofs and exactly one persisted activation event per success.
3. Complete the existing trustee's proof-of-possession flow after the reviewed application version is deployed; keep the trustee pending until proof succeeds.
4. Configure and probe CAS storage if full overall health is required; the current local health result remains degraded without it.

## Follow-up — 2026-10-23

After the builder explicitly approved applying the 11 pending migrations, `npx prisma migrate deploy --schema=prisma/schema.prisma` completed against the configured temporary Neon database. `npx prisma migrate status` now reports all 32 migrations applied. Read-only counts after migration show 54 skill rows, zero active trustees, and one trustee pending verification; the trustee transition was expected and approved. The database migration was not accompanied by an application deployment, environment-variable change, push, or merge. Runtime compatibility against the migrated database, the full authenticated 54-skill sweep, and the GitHub Actions runs remain unverified.

## Follow-up — trustee consensus hardening — 2026-10-23

The builder approved changing kill-switch consensus so activation and deactivation require unique active trustees' cryptographically verified votes against registered keys. Local code and regression tests now enforce mandatory global/tenant quorums, ignore caller-supplied thresholds and signatures, reject duplicate trustee DIDs and duplicate registered public keys, and honor the separate deactivation quorum. The durable production store now uses bounded transaction waits and avoids a redundant post-write database read.

Verification on the feature branch: governance expansion 155/155; shared governance store 7/7; complete local platform suite 739 passed, 0 failed, 2 environment-gated skips (741 total); SDK 32/32; changed-file ESLint, TypeScript, local production build, and `git diff --check` passed. The local build compiled, type-checked, and generated all 116 static pages.

The temporary Neon migration status check reported 32/32 migrations applied. The initial hosted E2E attempts exposed a 5-second transaction timeout and intermittent Neon pooler failures. The durable stores now use bounded 15-second transaction time and 10-second acquisition waits, consolidate vote reads, and return transaction-backed state without redundant post-write reads. Test cleanup uses a separately verified direct endpoint for the same Neon project, while the application-under-test continues to use the pooled `DATABASE_URL`.

The latest hosted E2E run passed 1/1 in 181.2 seconds with `SKILLOS_GOVERNANCE_E2E_TARGET=temporary-neon`. It exercised activation, registered-key quorum verification, deactivation and its configured timelock, concurrent deactivation, scoped capability behavior, tenant isolation, and general quorum voting. The `finally` block completed cleanup and asserted zero remaining test policies, trustees, kill-switch orders, and quorum proposals. This supersedes the earlier failed E2E attempts.

Final verification after the transaction changes: `npm run test:all` passed 739 tests, failed 0, with 2 environment-gated skips (741 total); SDK tests passed 32/32; `npx tsc --noEmit`, ESLint on the changed files, `npm run build:local` (116 static pages), and `git diff --check` passed. The verified follow-up is committed as `78c5c3b`. The approved merge to `main` is now unblocked by these checks. At this report checkpoint it is not yet merged or pushed, and no resulting deployment is confirmed.
