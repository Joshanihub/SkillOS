# SkillOS Release Readiness Audit

**Status:** DRAFT — IN PROGRESS
**Owner:** Builder
**Date:** 2026-10-23
**Version:** 1.0

## Purpose and scope

Track verified release-readiness findings across the SkillOS web platform, MCP runtime, CLI, billing, and production domain. This is an active audit, not a release approval. The repository-wide review is incomplete.

## Latest follow-up checkpoint — 2026-10-23

**Redis circuit-transition subscription, implemented locally:** the adapter now uses a dedicated duplicated ioredis subscriber connection, validates incoming event size and field bounds, catches listener failures, and exposes awaitable subscription cleanup. A disposable loopback Redis integration run verified lease contention and release, a concurrent epoch compare-and-swap (exactly one winner), circuit-state persistence, and Pub/Sub delivery between separate ioredis connections; the container was stopped and removed after the test. The adapter identifies itself as `redis-pubsub-best-effort`: Redis Pub/Sub does not replay events missed while a subscriber is disconnected, so this does not establish durable delivery or distributed consensus. The process default remains unavailable and no runtime is silently switched to Redis. Focused adapter tests passed 9/9 with the integration target enabled. `npm run test:all` passed 788 tests with 0 failures and 5 environment-gated skips (793 total); the SDK suite passed 32/32. ESLint and `npx tsc --noEmit` passed, and `npm run build:local` compiled successfully and generated all 116 pages/routes. The full suite and build used the repository's loopback Docker Postgres wrapper; the opt-in Redis check ran against a disposable loopback container. No Neon data, hosted Redis setting, or production deployment was changed.

**Hosted database gate:** the builder said they will rotate the exposed temporary-Neon credential after this run. I did not verify that rotation or access hosted Neon in this checkpoint; Neon persistence and workflow-graph E2E remain gated until rotation is confirmed.

**Agent execution lifecycle, implemented locally:** pause and termination now use visible `pausing` and `terminating` states while a provider request is active. Pending or already-paused executions terminate immediately; running requests transition only after the worker observes the control request at the provider-step boundary. Interrupted retries recover `pausing` to acknowledged `paused` and `terminating` to `terminated`; active states remain visible to workforce polling and block a second run. The previous `cancelOn` event was removed from this worker because Inngest documents that cancellation stops work between steps and does not interrupt a step already executing ([Inngest cancellation documentation](https://www.inngest.com/docs/durable-execution/guides-and-advanced/cancellation), accessed 2026-10-23). No schema migration was needed. This does not abort an in-flight provider request or add token streaming/checkpoint resume; resume still restarts the original input and may repeat model work. The exact behavior against hosted Neon remains unverified pending credential rotation.

**Verification, executed 2026-10-23:** agent lifecycle regression tests passed 7/7; the full platform suite passed 790 with 0 failures and 5 environment-gated skips (795 total); SDK tests passed 32/32; changed-file ESLint and `npx tsc --noEmit` passed; `npm run build:local` compiled successfully and generated all 116 routes/pages; `git diff --check` passed after cleanup. Tests and build used the loopback database wrapper. The temporary-Neon workflow graph test was skipped, and no hosted database, production setting, push, or deployment was touched.

**Source-control state:** Redis implementation commit `3911fe7` was fast-forwarded from `codex/readiness-hardening-next` into local `main`. The checked local and remote health/readiness/workflow branches have no committed changes missing from `main`. Nothing has been pushed or deployed.

**Marketplace update eligibility, written and verified locally:** the feed now matches feature-flagged database skill rows against the public catalog returned by the canonical skill reader, excludes deprecated or ambiguous slug aliases, and uses that same eligible set for subsection badges. Feed reads are bounded to the requested maximum of 10 entries while counts remain exact. This prevents an unreviewed database-only contribution from being announced as a public skill whose detail route cannot resolve. No database records were changed.

**Changelog navigation and archive, written and verified locally:** update cards now route to a published entry detail page, including old persisted changelog events whose stored `href` points only at `/changelog`. The public index no longer fabricates release entries from repository commits or assigns them the fixed version `1.4.0`; the admin auto-sync flow remains the mechanism that writes commit-derived records into the changelog ledger. The index now pages through all public entries in bounded batches of 50, with accurate range and total labels. Internal entries remain excluded from public detail routes.

**Update failure state, written and verified locally:** a failed count request now produces an actionable navigation indicator and retries on activation instead of hiding the badge as if the count were zero. `lastRefresh` now derives from the query's actual data update timestamp.

**Stripe customer portal, written and verified locally:** `POST /api/billing/portal` now authenticates first, looks up the Stripe customer only through the signed-in user's subscription row, ignores caller-supplied customer and return URLs, creates a Stripe-hosted session, validates the provider URL, and returns it with `Cache-Control: no-store`. Stripe return URLs use a validated configured public origin or Vercel deployment host; local HTTP is allowed only on loopback in development. Stripe availability for existing-customer management is separate from the provider selected for new checkouts, so existing Stripe subscribers can manage their account even when Paystack is selected for new purchases. When portal configuration is unavailable, paid Stripe plan cards direct the account to billing support. Stripe client construction is now shared by checkout, webhook, and portal code. No schema or database change was needed.

**Verification, executed 2026-10-23:** `npm run test:billing-portal` passed 11/11; the billing route/error-contract regression command passed 22/22; ESLint passed on changed source and tests; `npx tsc --noEmit` passed; `npm run build:local` compiled, type-checked, and generated all 116 pages including `/api/billing/portal`. Tests used a fake Stripe client for session creation, rejected invalid redirect URLs, and propagated provider errors. No authenticated provider sandbox round trip was run, so Stripe dashboard configuration and live account linkage remain unverified. No Neon records, provider settings, or production deployment were changed.

**Verification, executed 2026-10-23:** focused marketplace, changelog-link/event, workflow-owner authorization, approval fingerprint, and Streamable HTTP tests passed 21/21; ESLint passed on the changed files; `npx tsc --noEmit` passed; `npm run build:local` passed on the committed implementation and registered `/changelog/[entryId]` while generating all 116 static pages; `git diff --check` passed. The local build uses the loopback database wrapper and did not run migrations, seed, or sync commands. No Neon data, production settings, or deployments were changed. Authenticated production click-through remains unverified.

**Still open:** authenticated Stripe test-mode checkout/portal/webhook round trip, duplicate-event and provider/database partial-failure verification; temporary-Neon persistence verification for workflow graphs after rotating the exposed database credential; agent token streaming, persisted checkpoint/resume, and immediate cancellation of an in-flight provider request; and the full authenticated MCP, CLI/runtime, page/API, and production audit. Invoice persistence and current-state reconciliation are now implemented and locally tested, but provider behavior remains unverified. This checkpoint does not establish full-project release readiness.

## Current decisions

- An earlier production probe returned an empty skill API. A later read-only query to the temporary Neon database found 54 skill rows matching all 54 packaged skills, with no missing, mismatched, or extra records. A fresh anonymous production request now returns 52 skill metadata rows. The checked-in endpoint filters results by the caller's allowed access levels, so this anonymous count is not a total database count. No new database sync was performed during this recheck.
- Health, database connectivity, database catalog content, packaged registry content, and end-to-end product readiness are separate signals. The same live probe returned HTTP 200 `healthy` from `/api/health`, with `database: connected`, `registry: available`, and no `skillCatalog` field. This is consistent with the deployed endpoint's narrower infrastructure-health contract; it must not be interpreted as evidence that the DB-backed catalog is populated. The current local branch adds a distinct catalog-readiness signal, but that code is not confirmed deployed.
- The builder's latest instruction is to preserve the requested feature scope and implement missing pieces end to end rather than silently removing them. Any existing selector or label that implied capability without a working data path must be recorded as unfinished work and implemented or accurately described; UI presence alone is not evidence of completion.
- A previous MCP response was recorded as exposing zero skills. The fresh anonymous `/api/mcp` response exposes 49 tools but no skill-count field, so it cannot establish the total catalog count. The exact production commit remains unobserved. Commit `77265f5` changes registry discovery to use `getAllSkills()` so packaged skills remain discoverable without DB rows; it was not in `main` at the time of the earlier production probe and is included in the release branch being merged. The local build trace contains 54 distinct registry Markdown files.
- Historical marketplace links will be handled by compatibility routes so old stored `href` values do not require destructive edits to database records.
- Processed Paystack refunds must be reconciled from provider-confirmed events into a persistent ledger. Malformed `refund.processed` envelopes must fail and remain retryable.
- No production environment configuration or deployment was changed. After the builder's specific approval, the 11 pending migrations were applied to the temporary Neon database used by the production domain. Prisma now reports 32/32 migrations applied; read-only checks show 54 skill rows, zero active trustees, and one trustee pending verification. The trustee-state transition was expected; no application-level account, subscription, or API-key changes were made in this follow-up.

## Verified findings

### Trustee kill-switch consensus hardening

**Local implementation, executed 2026-10-23:** global and tenant kill-switch activation now always requires the configured trustee quorum. Proposals start without votes; caller-supplied signatures or thresholds cannot approve them. Trustee votes are verified against active, eligible registered public keys. A trustee DID and a registered key fingerprint can each count only once; duplicate registered keys cannot create multiple quorum seats. Deactivation uses its own configured quorum. The durable production store uses bounded transaction acquisition/timeout values and avoids a redundant post-write order read.

**Local verification:** `npm run test:governance-expansion` passed 155/155; shared governance-store tests passed 7/7; `npm run test:all` passed 739, failed 0, with 2 environment-gated skips (741 total); SDK tests passed 32/32; ESLint on changed files, `npx tsc --noEmit`, `npm run build:local`, and `git diff --check` passed. The build generated the production bundle and all 116 static pages.

**Temporary Neon verification, latest run 2026-10-23:** `npm run test:durable-governance:e2e` passed 1/1 in 181.2 seconds against the explicitly marked temporary-Neon target. The test exercised registered-key trustee votes, mandatory quorum, activation/deactivation, timelock timing, concurrent deactivation, scoped capability behavior, tenant isolation, and durable quorum voting. Its `finally` cleanup used a separately verified direct endpoint for the same database project and asserted zero remaining policy, trustee, kill-switch-order, and quorum-proposal fixtures. The migration status check reported all 32 migrations applied. Earlier E2E failures from pooler loss and default transaction timeouts are historical and were addressed by bounded transaction settings, fewer round trips, and direct-endpoint cleanup; they do not describe the latest passing run.

**Release gate:** local verification and temporary-Neon E2E passed. The builder approved the trustee-consensus change and merge to `main`. Commit `78c5c3b` is included in the current `main` history at `f20c668`; the newer workflow and marketplace commits are also on `main`. This does not confirm a production deployment.

### Marketplace update links

**Production, rechecked 2026-10-23:** `GET https://founderskillos.xyz/marketplace/skills/agentic-orchestrator` returned HTTP 404; the canonical `/skills/agentic-orchestrator` returned HTTP 200. The legacy path is still broken on the deployed version.

**Production recheck, executed 2026-10-22 22:30 UTC (2026-10-23 Nairobi):** the known canonical skill page and catalog pages `/connectors` and `/marketplace/templates` returned HTTP 200. The production templates HTML exposes `tmpl-research-pipeline`; its legacy detail URL `/marketplace/workflows/tmpl-research-pipeline` returned HTTP 404 while `/marketplace/templates` returned HTTP 200. Representative `/marketplace/connectors/example` also returned 404, but `/api/connectors` reports zero records, so no record-specific connector URL could be checked. `/api/sections/updates` returned HTTP 401 without a session, so the authenticated production feed and its persisted `href` values were not inspected. Fresh `/api/skills` returned `[]`; `/api/mcp` returned HTTP 200 with `stateless-streamable-http`, 49 tools, and zero skills; `/api/health` returned HTTP 200 `healthy` with database connectivity. Per the builder's clarification, the empty skill count is expected for the temporary DB and is not classified as a catalog defect. These service-health fields do not establish that the database catalog has rows or that authenticated MCP calls work.

**Production recheck, executed 2026-10-23 (read-only):** `/api/health` returned HTTP 200; `/api/skills` returned HTTP 200 with 52 metadata rows for an anonymous caller; `/api/mcp` returned HTTP 200 with `stateless-streamable-http` and 49 tools, but no skill-count field; `/docs/api` and the canonical `/skills/agentic-orchestrator` returned HTTP 200. The legacy `/marketplace/skills/agentic-orchestrator` still returned HTTP 404. The checked-in `/api/skills` handler applies the caller's effective access-level filter and omits skill content for anonymous callers, so 52 is not evidence of the total database row count. The earlier empty API and zero MCP count are historical observations, not current production measurements. This public check did not verify authenticated MCP execution, the exact production commit, or all 54 database rows.

**Local code, executed:** compatibility routes now exist for legacy skill, connector, and workflow paths. The local production build registered all three routes. GETs to a locally started production server returned Next redirect markers targeting `/skills/agentic-orchestrator`, `/connectors`, and `/marketplace/templates` respectively. This verifies the server-rendered redirect response; no authenticated tooltip click-through was performed.

**Release status:** the compatibility fix is included in the local feature-branch commit. Production remains unverified after any deployment because none was made.

**Follow-up clarification, 2026-10-22:** the builder confirms the live domain currently uses the temporary database and the missing skill rows explain the empty skill responses. This changes the catalog finding only; it does not explain the independent legacy URL 404, which was rechecked against production during this checkpoint. Port 3000 was initially inactive; I started the existing local production build and verified that the legacy page emitted a Next redirect marker targeting `/skills/agentic-orchestrator`. The local process was stopped after the check.


**Verification, executed 2026-10-23 before the database migration:** regenerated the local Prisma client; the focused trustee persistence/key-possession, health-catalog, and marketplace-link suite passed 24/24; ESLint passed on the changed trustee, health, and notifier files; `npx tsc --noEmit` passed; `npm run build` compiled, type-checked, and generated all 116 pages, including the three legacy compatibility routes; `git diff --check` passed with Git line-ending normalization warnings. These checks validate the checkout, not production behavior.

### Health banner and MCP endpoint

**Production, executed 2026-10-22:** anonymous `GET /api/mcp` returned HTTP 200 with `status: ok` and `transport: stateless-streamable-http`. This confirms endpoint reachability and advertised transport only; it does not verify an authenticated tool call, workflow authorization, or tenant isolation. Public `GET /api/health` returned `status: healthy` without admin-only MCP probe fields.

**Local configuration, inspected without printing the endpoint value:** `MCP_SERVER_URL` is configured, but its path does not satisfy the current health probe's required `/api/mcp` path. This is consistent with the local banner saying the MCP runtime needs attention. The authenticated local health response was not fetched, so this is a likely cause rather than a direct reproduction of the banner. The endpoint setting was not changed because it controls where workflow-scoped authorization tokens are sent; an end-to-end authorization check is still required first.

The current admin health path also reports `mcp-runtime-auth-unverified` as degraded when unauthenticated endpoint reachability succeeds. That is honest about missing execution evidence, but it means the global banner will remain degraded until an authenticated canary is designed and run; reachability alone cannot turn it green.

### Internal SDK contract

**Source audit, 2026-10-22:** `platform/src/lib/sdk.ts` is an internal Prisma-backed server module, not a published remote SDK. Its constructor previously accepted `apiKey` and `baseUrl` without using them; `activateSkill` accepted version, temperature, and access-level options without applying them; and its `allowed: true` response could be mistaken for an entitlement decision. Its memory method also documented database outages as empty results even though Prisma errors propagate.

**Local correction:** removed the unused API-key/base-URL and activation options, documented that route callers must authenticate and enforce entitlements, clarified `allowed` as artifact-load status, marked `region` as response metadata rather than routing, and corrected the database-error documentation. Updated `/docs/sdk` to match and removed the example that implied `SKILLOS_API_KEY` authenticated this direct-database module. This does not create a public API-key SDK; no such package or remote client is claimed.

**Verification:** focused workflow tests passed 34/34; ESLint passed on the changed SDK and documentation files; `npx tsc --noEmit` passed after the SDK contract correction. The seeded-database SDK integration suite was not run. No production route, data, or configuration changed.

### Public API documentation and deployed docs

**Source audit, 2026-10-22:** the prior API guides and `/docs/api` page claimed a complete interactive API reference, showed unsupported JavaScript/Python SDK clients, implied bearer keys worked on workflow routes, listed outdated quotas, used an obsolete workflow request shape, described a webhook subscription product with no matching source implementation, and showed unlabeled sample health counts. The internal SDK guide also pointed its integration test at Neon and described DB errors as empty results. The current route handlers instead require sessions for workflow REST methods, apply a process-local best-effort request limiter, expose daily quotas that default to code values but can be DB-overridden, and report MCP over stateless Streamable HTTP. Source search found no customer-managed outgoing webhook configuration/store/delivery pipeline; the decision audit sink is environment-controlled and billing webhooks are inbound provider callbacks.

**Local corrections:** marked the API reference partial; corrected skill/workflow response and request shapes, route-specific auth, rate-limit and quota descriptions, health fields, MCP discovery transport, dynamic tool discovery, API-key page path, and SDK test database guidance. Removed unsupported public SDK and customer-webhook claims. Corrected the internal SDK constructor and option contract as described above. At the earlier empty-catalog probe, the builder identified missing temporary-database rows as the cause. The fresh anonymous API response now returns 52 records; this filtered count is not the total database row count.

**Production, executed 2026-10-22:** `/docs/api` and `/docs/sdk` both returned HTTP 200 but still serve the old page content: production `/docs/api` contains the “Complete API reference” claim, a bearer API-key workflow example, and the old 10-skills/day quota; production `/docs/sdk` still contains the `SKILLOS_API_KEY` constructor sample. Production `/openapi.json` returned HTTP 200 with metadata version `6.0.0` and seven operations. The local documentation corrections are not live because no deployment was made.

**Earlier production recheck, executed 2026-10-23:** `/docs/api` contained the “Complete API reference”, “10 ordinary skills/day”, and “interactive documentation” claims; `/docs/sdk` contained `SKILLOS_API_KEY`. The live `/openapi.json` declared global bearer/session security, bearer-only workflow security, `search` instead of the route's `q` parameter, and `stateless-json-rpc-over-http` instead of the deployed MCP transport. That earlier MCP response was recorded as reporting zero skills; the fresh response does not include a skill-count field, so the old count is historical and cannot establish the current total.

**Fresh production recheck, executed 2026-10-23 (read-only):** `/docs/api` and `/docs/sdk` returned HTTP 200 and still contain those unsupported claims; `/openapi.json` returned HTTP 200, metadata version `6.0.0`, seven operations, and the stale `stateless-json-rpc-over-http` string. `/api/health` returned `healthy`, with `database: connected` and `registry: available`. This confirms those endpoints are reachable and the documented claims remain stale; it does not verify authenticated product behavior or overall release readiness.

**Local OpenAPI correction, written and executed 2026-10-23:** updated `platform/public/openapi.json` to remove incorrect global authentication, declare optional authentication for public skills and health routes, use session-cookie auth for workflow and admin routes, correct the skill query parameter and skill response fields, document the actual workflow request/response envelope and session-only access, describe dynamic MCP discovery and Streamable HTTP, and distinguish flat route errors from the shared nested error envelope. The spec is explicitly labeled partial. JSON parsing and focused assertions passed for all seven documented operations, route-specific auth, the `q` parameter, workflow shape, MCP transport, and degraded-health response. No production deployment was made.

**Coverage limit:** a source inventory matched all 23 endpoint/method references in `docs/API-REFERENCE.md` to route handlers, and all seven OpenAPI operations matched source handlers after accounting for the `/api` server prefix. That verifies route existence only, not every schema, response, auth rule, or production behavior. API request/response contracts still need route-by-route review.

### Billing and refunds

- Added a strict parser for Paystack `refund.processed` payloads, safe partial/full refund accounting, and a persisted `PaystackRefund` ledger model with an additive SQL migration.
- Refund processing is idempotent by provider refund reference, locks the invoice row while accounting concurrent partial refunds, checks currency and amount bounds, and updates invoice status only after the refund record is created.
- Invoice text/PDF output includes recorded processed refunds. Text invoice responses now use `Cache-Control: private, no-store`.
- Paystack checkout now narrows the active subscription before reading its provider field; the earlier nullable-state type error is fixed.
- A processed event whose payload status is missing or not `processed` now fails instead of returning a false reconciliation success.
- `prisma generate` completed against the local schema. The refund ledger migration was applied only to a disposable loopback PostgreSQL container with no volume; no persistent or Neon database was migrated.
- Added `src/lib/paystack-refund-postgres.integration.test.ts` and `npm run test:refunds:postgres`. The test exercises actual PostgreSQL row locking, refund uniqueness, status transitions, and failure cases. It checks idempotent duplicate delivery, partial-to-full refunds, concurrent partial refunds, currency mismatch, over-refund, and missing invoice behavior. A deliberate wrong-database negative control was rejected before connecting.
- The persistent local integration database is a separate existing state: it has 35 public tables, while `prisma migrate status` reports all 29 repository migrations as unapplied. It was not modified. Do not run `migrate deploy` against that database until its schema/migration-history mismatch is reconciled.

### Model credential state

**Source audit, 2026-10-23:** when credential lookup or decryption failed on `/dashboard/models`, the page showed an error banner but still rendered providers as unconfigured and left save controls enabled. `POST /api/models/keys` used an upsert that could overwrite an active encrypted credential without first establishing that the existing value was readable.

**Local correction, written:** unreadable provider records now display an unknown state and disable that provider's update, revoke, and add controls; a database read failure marks all provider states unknown. The save API now reads and decrypts an active saved credential before replacement and returns `409` without writing if that existing value cannot be verified. Missing and revoked records remain eligible for a new key, and an existing readable key remains replaceable by the authenticated owner. This does not validate the provider key with the provider; the UI continues to say that save confirms storage only.

**Verification, executed 2026-10-23:** `npx tsx --test src/lib/model-credential-policy.test.ts` passed 4/4 cases for missing, revoked, readable-active, and unreadable-active credentials. ESLint passed for the changed API, page, component, and policy files. `npx tsc --noEmit` passed. A database-backed route test, authenticated browser flow, and production verification have not been run; no DB, production setting, or deployment was changed.

### Community registry activity labels

**Source audit, 2026-10-23:** the community page labeled rows ordered by `Skill.createdAt` as “Recently published,” but the schema does not provide a publication timestamp. The activity list reads database rows, while the registry count above is sourced from packaged registry files; these sources can legitimately differ when the selected database has no skill rows.

**Local correction, written:** the section is now labeled “Recently added registry entries,” explains that it is sorted by database record creation time, distinguishes it from packaged registry files, and names an empty database-backed list without claiming the catalog itself is empty. No user or contributor identity is exposed. Rendering and production behavior have not yet been checked after this label change.

**Capability restoration, written:** the earlier community activity signals were restored as live database aggregates. Registered-account, source-URL knowledge-record, and approved-submission counts are hidden below five; weekly activation counts are aggregated by skill and only displayed at five or more. The page does not query or display contributor names or private knowledge content. Metrics show an unavailable label if the database read fails. Counts describe registered accounts and activation events, not active or unique users. The threshold is small-count suppression, not differential privacy, and does not prevent differencing across repeated public snapshots.

**Verification, executed 2026-10-23:** community aggregate threshold tests passed 3/3; the combined catalog, link, credential-policy, and privacy-threshold suite passed 14/14; ESLint passed for the touched community and model credential files. A fresh production build compiled, type-checked, and generated all 116 pages. No authenticated browser render or production deployment was performed.

### MCP conformance surface

**Source audit, executed 2026-10-23:** `POST /api/conformance/run` accepts client declarations, hashes them into a receipt, and explicitly reports zero evaluated checks and `UNVERIFIED`; it does not execute a tool, persist a run, verify tenant isolation, or establish provider reachability. `GET /api/conformance/matrix` and the badge endpoint currently report the full inventory as `UNVERIFIED` with no passing-run evidence.

**Classification:** this is an incomplete feature, but the current endpoints do not falsely claim verification. The digest only detects changes to the submitted receipt and is not proof. The requested end-to-end conformance capability remains open: a trusted runner must execute named checks, store immutable run evidence, and feed the matrix from persisted results. Client declarations must never promote a tool to `VERIFIED`.

### Checks executed

| Surface | Check | Result |
|---|---|---|
| Platform | `npx prisma generate` | Passed; Prisma Client generated locally |
| Platform | `npx tsc --noEmit` | Passed |
| Platform | `npm run lint` | Passed across the platform |
| Platform | `npm run build` | Passed; Next.js compiled, type-checked, and listed the compatibility routes |
| Platform | Focused billing, refund, invoice, webhook-idempotency, and health tests | 55 passed, 0 failed |
| Platform | `npx tsx --test src/lib/marketplace-update-links.test.ts src/lib/health-catalog.test.ts` | 7 passed, 0 failed |
| Platform | `npm run test:refunds:postgres` | Passed; generated Prisma Client, applied 29 migrations to no-volume loopback Postgres, and ran 1 integration test with all assertions passing |
| Platform | `npx tsc --noEmit` after refund integration addition | Passed |
| Platform | `npx eslint src/lib/paystack-refund-postgres.integration.test.ts` | Passed |
| Platform | `node --import tsx --import ./scripts/register-server-only-test.cjs --test src/lib/health-polling.test.ts src/lib/workflow-executor.test.ts src/lib/workflow-mcp-client.test.ts src/lib/workflow-execution.test.ts` | 13 passed, 0 failed |
| Platform | Focused workflow suite including SDK queue, owner scope, approval gates, MCP auth/client, and quota tests | 34 passed, 0 failed |
| Platform | `npx tsx --test src/lib/community-public-aggregates.test.ts src/lib/model-credential-policy.test.ts src/lib/marketplace-update-links.test.ts src/lib/health-catalog.test.ts` | 14 passed, 0 failed |
| Platform | ESLint on model credential API, page, component, community page, and policy files | Passed |
| Platform | `npx tsc --noEmit` after model credential state correction | Passed |
| Platform | `npm run build` after model credential hardening and privacy-suppressed community metrics | Passed; Next compiled, type-checked, generated all 116 pages, and listed the legacy marketplace compatibility routes |
| Platform | `npx eslint src/lib/sdk.ts src/app/docs/sdk/page.tsx` | Passed after SDK contract correction |
| Platform | `npx tsc --noEmit` | Passed after SDK contract correction |
| Platform | `npx eslint src/lib/sdk.ts src/app/docs/sdk/page.tsx src/app/docs/api/page.tsx` | Passed |
| Platform | Focused trustee/policy persistence and key-validation tests | 9 passed, 0 failed; injected delegates, no database writes |
| Platform | ESLint on trustee registry, route, UI, and focused tests | Passed |
| Platform | `npx tsc --noEmit` after trustee registry hardening | Passed |
| Platform | `npm run build` after trustee registry hardening | Passed; Next.js compiled, type-checked, generated all 116 pages, and listed registry routes |
| Platform | Trustee challenge/proof, replay/concurrency, persistence, key-boundary, and health-catalog tests | 20 passed, 0 failed; injected storage, no database writes |
| Platform | Prisma schema validation after trustee challenge schema change | Passed at that checkpoint; the migration had not yet been applied |
| Platform | ESLint on trustee proof, persistence, routes, UI, and health changes | Passed |
| Platform | `npx tsc --noEmit` after trustee proof and transaction changes | Passed |
| Platform | Production `GET /docs/api`, `GET /docs/sdk`, `GET /openapi.json` | HTTP 200; old docs content remains deployed; OpenAPI metadata 6.0.0 with 7 operations |
| Repository | Documented route/method inventory compared with source handlers | 23/23 API Reference pairs and 7/7 OpenAPI operations matched; contract schemas not verified by this comparison |
| CLI | `npm run build` and `npm test` | Passed; 12 tests total |
| MCP runtime | `npm run build` and `npm test` | Passed; 65 tests; integrity check found 54 active skills and a matching 65-file registry mirror |
| Repository | `git diff --check` | Passed; Git emitted CRLF normalization warnings for existing working-tree files |

## Explicit incomplete areas

### Capability preservation review — emergency controls

**Implemented and verified locally, 2026-10-23:** durable kill-switch orders, activation/deactivation votes, and quorum proposals are stored in PostgreSQL. Trustee enrollment requires a short-lived, tenant/DID-bound Ed25519 proof-of-possession challenge. The admin routes and console now use these stores. Agent workers, workflow steps, and the direct agent queue path check the durable kill switch and deny on active or unreadable control state. A disposable-PostgreSQL integration test exercises activation, duplicate-vote denial, signature validation, deactivation timelock, tenant/agent/capability scope, expiry, and verifies an active global order prevents queue creation.

**Storage and failure behavior:** policy and trustee mutations require successful database operations; database or verification failures do not report success. New trustee records remain pending until proof verification. The UI limits keys to the representation the server actually verifies.

**Trustee activation and migration:** proof checks expiry, nonce, signature, trustee status, and a conditional single-use update in one transaction. After the builder's explicit approval, the trustee-possession migration was applied to temporary Neon on 2026-10-23. Before migration there was one `ACTIVE` trustee; after migration read-only verification found zero `ACTIVE` and one `PENDING_VERIFICATION` trustee. Re-activation requires completing proof of possession through the implemented flow; do not manually restore `ACTIVE` status.

**Residual scope:** possession proof establishes control of the private key, not independent DID identity or hardware backing; identity remains admin-attested. WebAuthn/FIDO2, provider-backed HSM/KMS, and PQC/hybrid signature verification remain unsupported. The persisted generic quorum proposal API also has no execution consumer, so an approved generic proposal does not itself authorize an application action. Do not claim these capabilities are operational.

- The branch changes many files across the web platform, CLI, runtime, registry, and documentation. They are committed as requested, but have not received a file-by-file independent review; review the diff before merge or deploy.

- Agent execution is a single non-streaming Anthropic call. Lifecycle status now stays `pausing` or `terminating` until the provider step ends; the request does not interrupt the active provider call. Resume starts from the original input and does not use a saved execution checkpoint. MCP descriptions and workforce history disclose the boundary. Hosted transition behavior and provider billing implications remain unverified.
- `RedisDistributedAdapter` now implements cross-process transition subscription through best-effort Redis Pub/Sub, but missed events are not replayed after disconnect and this is not durable consensus. The process default remains unavailable; no runtime is silently switched to Redis. Production synchronization still requires an explicitly configured Redis adapter and an operational Redis service.
- Admin identity resolution has a documented hard-coded bootstrap fallback when `ADMIN_CONFIG_VERSION` is unset. Production admin configuration was not inspected. Whether that fallback is active is unknown; any change would alter a security control and needs an explicit human checkpoint.
- The full project audit is not complete. Several production-facing integrations and all page states have not been verified end to end.
- Authenticated production MCP tool execution, production billing webhooks, runtime behavior of the current feature branch against the newly migrated database, and all UI states have not been verified end to end.
- The local MCP endpoint setting does not match the current `/api/mcp` health-probe path. The signed-in banner's exact payload and production's admin-only health response remain unverified; do not infer authenticated MCP readiness from the public GET result.
- After endpoint reachability, authenticated MCP execution is still explicitly unverified by the health route and currently contributes to admin degraded status. A separate authenticated canary needs owner-scoped credentials, tenant-isolation checks, and a safe no-op/read-only tool before that status can be upgraded honestly.

## Production and data controls

- Per the builder, the live production domain is currently using the temporary Neon database. Before migration, a read-only comparison found its 54 skill rows matched the 54 packaged skills. After explicit approval, all 11 pending migrations were applied; Prisma reports the schema up to date and read-only checks confirm 54 skill rows and the intended trustee transition. The reset-bound primary database was not queried or modified.
- The refund ledger migration is now applied. It creates an empty ledger table with a unique provider refund reference and restricts invoice deletion when refund evidence exists; persistence behavior still needs its isolated PostgreSQL integration run.
- No production deploy or environment-variable change was made. Do not claim the legacy link fix, refund reconciliation, or current source changes are live in production.
- The additive schema can remain during an application-code rollback. Do not drop the refund table or rows as a rollback shortcut. Do not manually restore the trustee to `ACTIVE`; require the proof-of-possession flow.

## Next actions

1. After the builder rotates the exposed temporary-Neon credential, run `npm run test:workflow-graph:e2e` with `SKILLOS_WORKFLOW_GRAPH_E2E=1` and `SKILLOS_WORKFLOW_GRAPH_E2E_TARGET=temporary-neon`; verify graph persistence, conditional routing, and fixture cleanup.
2. Run an authenticated Stripe test-mode checkout/portal/webhook round trip; verify duplicate delivery, out-of-order events, and provider/database partial failure without touching a live subscription.
3. Add token streaming and durable checkpoints to agent execution, or keep the existing one-call mode and implement a verified provider-abort path; test pause, termination, worker interruption, and resume against a disposable database before claiming checkpointed execution.
4. Finish authenticated MCP, all-skill, CLI/runtime, and page/API verification against the current temporary production-like database; record provider prerequisites and results by surface.
5. Review push/deployment and later primary-database cutover as separate release gates after provider checks, with rollback and a deliberate data-transfer plan.

## Assumptions ledger

| Assumption | Evidence | Revisit trigger |
|---|---|---|
| The temporary Neon database contains the complete packaged skill catalog. | Read-only comparison found 54 packaged skills and 54 matching database rows; no sync was needed. | Recheck after any registry or database migration. |
| Existing update-event `href` values may use legacy marketplace paths. | Production legacy route currently returns 404; historical DB values were not inspected. | Inspect the actual event rows and verify after deployment. |

## Follow-up — executable workflow graphs — 2026-10-23

**Finding, confirmed by source review:** the workflow canvas offered concurrent and conditional shapes that were not represented in persisted definitions or execution. Saving reduced a workflow to an ordered skill-name list, and both direct and Inngest runners executed the list sequentially. The display could therefore imply branches and conditions that did not run.

**Implementation, written:** workflow definitions now persist a versioned topology and up to ten named stages with skill, purpose, dependencies, `all`/`any` dependency policy, and optional scalar run-input conditions. The builder saves and reloads this graph alongside the legacy skill/step fields. The canvas renders saved edges rather than invented branches, allows dependency and condition editing, validates cycles and invalid conditions, and exposes a bounded JSON run-input editor. API boundaries validate skills, graph structure, body shape, and a 10,000-byte run-input limit. Context passed to stages is bounded to 12,000 characters.

Both the direct executor and durable Inngest runner now follow stable topological levels. Independent stages run in bounded batches of at most four; each durable stage uses a stable graph-stage ID and skipped stages produce audit events. Conditional stages with missing or non-scalar paths skip; they never evaluate expressions. `any` joins run after their dependencies settle if at least one succeeded. Legacy definitions retain the old sequential execution path and Inngest step IDs so existing durable retries keep their memoization keys.

Inngest v4's current TypeScript reference documents independent `step.run()` calls running in parallel when collected with `Promise.all`; it also specifies `Promise.allSettled()` when every outcome must be observed. The runner uses the latter to wait for all peers before processing failures. [Inngest TypeScript v4 parallel steps](https://www.inngest.com/docs/durable-execution/primitives/group-parallel) (checked 2026-10-23).

**Verification, executed 2026-10-23:** graph tests passed 15/15; the updated workflow suite passed 49/49; full `npm run test:all` passed 767 tests, failed 0, with 3 environment-gated skips, and the SDK suite passed 32/32. Changed-file ESLint, `npx tsc --noEmit`, `git diff --check`, and `npm run build:local` passed; the build generated all 116 static pages and registered the workflow API and dashboard routes. The graph persistence test was one of the gated skips. The full build and suite use the repository's loopback database wrapper.

**Hosted verification not run:** one explicit temporary-Neon graph test attempt was stopped by the repository's Neon guard before any test fixture was written. During local environment inspection, a command printed the temporary database connection URI in tool output. No URI or password is recorded here or in source; treat the credential as exposed and rotate it before the next hosted database test. The graph integration test is guarded by both an explicit test flag and an exact `temporary-neon` target check. After verifying those checks and matching pooled/direct Neon project URLs, the test temporarily sets `NODE_ENV=production` for importing the application modules so the repository guard permits this production-like test, then restores the original value. It uses uniquely named fixtures and asserts cleanup. It has not yet been executed successfully, so persistence and cleanup on Neon remain unverified. No production settings or deployment were changed.

## Follow-up — Stripe invoice lifecycle and final local verification — 2026-10-23

**Finding:** Stripe webhook handling previously marked every subscription for a customer `past_due` on an invoice failure and did not persist Stripe invoices. This could update an unrelated subscription and left invoice history, service periods, and annual/monthly billing interval out of sync with the provider.

**Implementation:** checkout and subscription updates now resolve string or expanded Stripe IDs, verify customer ownership, map configured recurring prices to a SkillOS plan and interval, and derive subscription periods from current subscription items. The webhook handles finalized, payment-failed, paid, voided, and marked-uncollectible invoice events by retrieving current Stripe invoice/subscription state, validating the customer and owner, resolving the service period from matching subscription invoice lines (with bounded pagination), and persisting a `stripe:<invoice-id>` record. Invoice writes are owner-scoped and serializable; stale updates cannot downgrade paid/refunded/cancelled history. Dunning notifications are sent only for a payment-failed event whose current provider invoice is open. The schema change only clarifies the existing invoice-status comment; no migration was needed.

**Trustee approval:** the builder reconfirmed approval for trustee-consensus hardening. That implementation is already in local `main` (`6789942`, `78c5c3b`) and the current full suite exercised its duplicate-vote, invalid-signature, duplicate-key, activation-quorum, and deactivation-quorum regressions. Global/tenant and explicitly consensus-governed orders require registered-key trustee votes; the existing narrow agent/capability emergency path remains immediate by design. No duplicate code change was made.

**Verification, executed locally:** Stripe invoice unit/reconciliation tests and focused governance/kill-switch tests passed 27/27; disposable PostgreSQL billing integration passed 2/2 after all 32 migrations were applied to an isolated no-volume container; `npm run test:all` passed 783 with 0 failures and 4 environment-gated skips (787 total); the SDK suite passed 32/32; changed-file ESLint and `npx tsc --noEmit` passed; `npm run build:local` passed, compiled and type-checked the production bundle, and generated all 116 static pages and API routes; `git diff --check` passed. A direct focused-test invocation initially stopped at the production-database guard because the shell inherited a Neon URL; it was rerun with loopback-only database URLs and passed. The guard stopped that first invocation before any database write.

**Hosted/provider status:** no Stripe provider round trip, Neon read/write, environment change, push, or deployment was performed in this follow-up. The builder plans to rotate the previously exposed temporary-Neon credential after this run; until that rotation is complete, hosted database tests remain blocked. Local success does not establish Stripe dashboard configuration or production webhook behavior.
