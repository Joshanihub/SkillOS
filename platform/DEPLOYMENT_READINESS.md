# SkillOS Labs Inc deployment readiness

This is a configuration checklist, not a claim that any provider is funded or
live. Features fail closed when their corresponding entries are absent.

## 2026-10-25 current production and OAuth recheck — 15:01 UTC

Public read-only requests at approximately 14:56 UTC found `/api/mcp` returned
HTTP **200** with Streamable HTTP, **49** tools, **54** skills, and protocol
support for `2026-07-28` and `2025-03-26`. `/api/health` returned HTTP **207**
with `cas-storage` as the only degraded service; database, registry, and skill
catalog were operational. This does not prove every tool or workflow works.

The production Agentic Orchestrator compatibility URL returned HTTP **307** to
the canonical skill page, and both the underscore and hyphen skill URLs returned
HTTP **200**. The specific marketplace detail-link 404 was not reproducible on
the public domain. Local `localhost:3000` was stopped, so the screenshot's exact
local click was not tested. Production changelog APIs currently return zero
public entries; the current Neon snapshot has zero changelog rows and zero
update-event rows, which is an empty-data state rather than a populated release
feed.

The approved `20261024120000_oauth_token_revocation_and_replay_protection`
migration was already applied to the configured Neon target. OAuth route,
PKCE/revocation security, and a persisted token-revocation integration against
that target passed **15/15**. The integration's synthetic users, clients,
refresh tokens, and access-revocation rows were removed; a follow-up query
found zero leftovers. No schema migration, production setting, or deployment
was changed in this recheck.

The repository commit and deployment status are tracked dynamically (for live SHA, see `/api/health`; for current ledger counts and ground truth, see `IMPLEMENTATION_LEDGER.md`). All named local and remote `codex/*` branches have zero commits
missing from `main`; only the main worktree is active. GitHub CLI is unavailable
here, so attached PR #3 was not inspected or merged. CAS provider configuration,
deployed source SHA, authenticated workflow tenant denial, real model execution,
provider-backed billing, and the broader page/API/accessibility/scale audit
remain open release gates.

## 2026-10-25 MCP health-banner fix

An authenticated production timing probe measured `system_health` at roughly
11.6 seconds for the tool call. The previous health probe used a three-second
budget for the entire reachability and authenticated-tool path, which could
mislabel a valid slow MCP runtime as unavailable. The implementation now uses
a three-second endpoint reachability timeout and a bounded 15-second
authenticated-tool timeout. Focused health/MCP tests passed **20/20**;
`npm run test:mcp` passed; and `npm run build:local` generated **116/116**
routes. No production setting or database row was changed by this fix.

## Final public production read-only check — 2026-10-25 00:51 UTC

The deployed `/api/mcp` returned HTTP **200** with `status=ok`,
`stateless-streamable-http`, **49** tools, and **54** skills. The deployed
`/api/health` returned HTTP **207** with `status=degraded` and only
`cas-storage` in `degradedServices`. This confirms public gateway reachability,
not authenticated activation, workflow execution, quota-boundary behavior,
tenant isolation, provider round trips, or CAS durability. The local health
probe timeout fix still requires publication before it can affect the signed-in
banner.

## 2026-10-25 verification checkpoint

The local release checks now cover both MCP protocol generations and the
standalone runtime: the modern and legacy `/api/mcp` clients, the activation
gate against disposable PostgreSQL, workflow authorization, CLI stdio
handshake, registry integrity, billing portal, health, changelog, and CAS
truthfulness suites all pass in the recorded session audit. The CLI doctor uses
a bounded 15-second cold-start window and reports an early runtime exit as a
failure. This is source/build evidence; the separate authenticated production
canaries below do not replace quota-boundary, workflow, tenant, or
provider-backed verification.

The current full platform test command completed 1,023 tests with 1,014 passes,
zero failures, and nine explicit skips. The skipped checks require hosted/provider
resources (real Redis, hosted Neon activation/checkpoint/graph, OAuth migration,
Paystack/Stripe persistence, and billing preference persistence); no skipped
case is counted as a pass.

The repository-loaded Neon target was checked read-only: 35 migrations are
current and the 54 packaged skills have 54 matching database rows. No database
write or deployment was performed by this checkpoint. One later authenticated
activation canary is recorded below. Public production health still reports
`casStorage=not_configured`; CAS credentials are the remaining required storage
configuration before that banner can become fully healthy.

### Fresh authenticated modern MCP canary — 2026-10-24 23:50 UTC

- Production `/api/mcp` returned HTTP **200** and advertised both supported
  protocol generations, 49 tools, and 54 skills.
- The official modern MCP client negotiated the modern protocol, completed
  `tools/list`, and executed the read-only `system_health` tool successfully as
  the authenticated platform owner on Enterprise.
- The returned health report confirmed database connectivity, registry artifact
  integrity, entitlement metadata coverage, and connector catalog access. It
  explicitly did not run activation, external provider execution, workflows, or
  full conformance.
- Public `/api/health` returned HTTP **207** with CAS as the only degraded
  service (`casStorage=not_configured`). This is current evidence that the MCP
  read path is operational; it is not evidence of activation, tenant isolation,
  workflow execution, billing-provider behavior, or CAS durability.

### Workflow Studio catalog evidence — 2026-10-25

Commits `4865856` and `703bdb0` remove stale hard-coded workflow skill
identifiers from both the builder and the DAG editor. The dashboard now
receives the live verified catalog from the server, resolves template aliases to
canonical identifiers, derives custom selector tiers from catalog metadata, and
disables saving when the catalog or a stage identifier is not verified. The DAG
editor shows an unavailable persisted stage instead of inventing a replacement.
Resolver/template tests passed **4/4**. The full workflow suite
passed **54/54**, the MCP suite passed **32/32** SDK checks plus **37/37** route
and helper checks, and the local production build generated **116/116** routes.

### Current-source suite rerun — 2026-10-25

After the latest source and documentation changes, `npm run test:all`
completed **1,023 tests: 1,014 passed, 0 failed, 9 skipped** and the SDK
suite completed **32/32**. The nine skips are explicit hosted/provider checks,
not simulated successes. This rerun was local and read-only with respect to
production settings and database rows; the public CAS degradation and the
unverified provider, workflow, tenant, quota-boundary, and telemetry gates
remain unchanged.

### Fresh authenticated production activation canary — 2026-10-25 00:28 UTC

The official MCP client connected to the deployed `/api/mcp` with the
user-scoped API key held in the local environment, listed 49 tools, resolved
`agentic_workflow_specialist`, and completed `activate_skill` with an immutable
`Artifact SHA-256` proof and no MCP error. This verifies one authenticated
production activation path. It does not prove quota exhaustion behavior,
durable telemetry persistence, workflow execution, or cross-tenant isolation.

The direct `/api/mcp/activate` route returned `404 SKILL_NOT_FOUND` for a
nonexistent skill before entitlement consumption. Historical marketplace links
returned `307` to `/skills/agentic-orchestrator`, whose canonical route returned
`200`.

### Fresh production MCP canary — 2026-10-24 22:41 UTC

Using a user-scoped API key without printing or persisting the secret, the
deployed legacy Streamable HTTP route completed the read-only `system_health`
call with HTTP 200 and authenticated the caller as `platform_owner` on
Enterprise. `tools/list` exposed 49 tools, including `activate_skill`.

The deployed discovery response still advertises only `2025-03-26`, and a
direct `2026-07-28` request returned HTTP 400. The modern protocol adapter is
therefore local and tested but not verified in the current deployment.
Production activation, write/quota behavior, tenant isolation, and deployment
SHA remain separate gates.

## Free or existing-platform configuration

| Capability | Required setup | Status to verify after deploy |
| --- | --- | --- |
| Database and migrations | Neon `DATABASE_URL`; run `prisma.ps1 migrate deploy` from `platform` | `prisma migrate status` says up to date |
| Authentication | Auth secret plus GitHub/Google OAuth callback configuration | Sign-in succeeds for a consented test account |
| Connector credentials | A 64-hex-character `CONNECTOR_ENCRYPTION_KEY` | Store then explicitly test one connector credential |
| MCP client configuration | User signs in through supported MCP OAuth, or configures a user-scoped SkillOS Labs Inc API key in the client | Imported configuration contains no service secret and a real client completes an authenticated `list_skills` call |
| MCP protocol compatibility | `/api/mcp` preserves the `2025-03-26` handshake path and also serves the `2026-07-28` stateless protocol through the official MCP TypeScript SDK v2 | Local legacy and modern SDK clients negotiate, list tools, and execute a tool; an authenticated production modern read-only `system_health` call was verified on 2026-10-24. Production activation, writes, workflow execution, tenant isolation, and deployment identity remain unverified |
| Workflow endpoint | Production derives same-origin `/api/mcp` from `NEXT_PUBLIC_URL`; non-production requires a same-origin `MCP_SERVER_URL` ending in `/api/mcp` | Authenticated health probe completes `system_health`; workflow client uses owner-scoped tokens only on that endpoint |
| Workflow safety gate | `WORKFLOW_EXECUTION_ENABLED=true`, `WORKER_SECRET`, Auth.js signing secret, `OPENAI_API_KEY`, and production Inngest event/signing keys | An approval-required workflow records `awaiting_approval`; a worker run is tested with the owning user's entitlement and a cross-tenant denial |
| Agent Passport CAS storage | CAS-specific Cloudflare R2 or S3 credentials (`CAS_R2_*` or `CAS_S3_*`) | Health reports `casStorage=reachable`; object write/read, digest verification, and missing-object behavior pass |
| Private media storage | Cloudflare R2 bucket, bucket-scoped Object Read/Write token, and documented CORS | A small JPEG uploads and remains owner-bound |

## Services that may need credits or paid plans

| Capability | Provider | Required configuration | Do not claim live until |
| --- | --- | --- | --- |
| Evidence-backed web research | Tavily | `TAVILY_API_KEY` | MCP `research_query` returns real evidence for a test question |
| Photo analysis and voice transcription | OpenAI | `OPENAI_API_KEY`, optional `OPENAI_VISION_MODEL` | One private photo and one short voice note reach `ready` |
| Skill Studio extraction and workflow model steps | OpenAI, Anthropic, Gemini, Mistral, or OpenRouter | At least one provider key with available quota | A manually approved test run completes without a simulated response |
| Agent-seat execution | Inngest and Anthropic | Production Inngest event/signing keys and `ANTHROPIC_API_KEY` | Create an owner-scoped agent seat, dispatch one run, verify terminal status and output; a pause can persist a completed provider response checkpoint and resume it without repeating that call. Provider-token streaming and a real Anthropic provider run still need separate verification. |
| Durable workflow execution | Inngest | production event key/signing configuration and sufficient plan limits | A queued run reaches a terminal state once, with no duplicate execution |
| Billing | Stripe | `BILLING_ENABLED=true`, Stripe secret/webhook keys, price IDs | Checkout, webhook, and customer portal succeed in Stripe test mode before live mode |
| Billing | Paystack | Live secret key, currency, and matching plan codes plus minor-unit amounts | A test payment is independently verified before `PAYSTACK_BILLING_ENABLED=true` |
| Paystack payment-method management | Paystack recurring subscription and hosted management link | The owner reaches Paystack's page; SkillOS does not claim a payment method changed before provider confirmation |
| AI cost attribution | SkillOS Labs Inc database | `AI_COST_TRACKING_ENABLED=true`; verified per-model rates before enforcement | Admin AI Costs shows completed calls, with unknown prices labelled unpriced |
| Durable evaluation evidence | SkillOS Labs Inc database; apply migration `20260929190000_add_evaluation_run_evidence` through `prisma migrate deploy` | Admin evaluation history loads and a real-provider evaluation records a receipt with `auditLogStatus: "recorded"` |
| Email | Resend | `RESEND_API_KEY` and a verified sending domain | A transactional email is accepted and delivered |
| Provider-specific connectors | GitHub, Slack, databases, M-Pesa, and others | User-owned credentials plus each provider's scopes and, for OAuth, callback/app setup | An explicit `test_connector` result reports `provider_verified` |

## Before enabling money-moving or externally visible actions

1. Use sandbox/test mode where the provider offers one.
2. Set approval-required workflows to true.
3. Confirm error alerts and retry paths without spending production funds.
4. Rotate any credential that was copied into a local test shell or external tool.

### Paystack deployment notes

Set `PAYSTACK_CALLBACK_URL` to the public `/dashboard/subscription` URL and
`PAYSTACK_WEBHOOK_URL` to the public `/api/billing/paystack/webhook` URL, then
enter the webhook URL in the Paystack dashboard. A Paystack browser callback
never activates a plan by itself: SkillOS Labs Inc verifies the provider transaction and
matches its reference, amount, currency, and user metadata before it updates the
subscription. Paystack subscription availability depends on the account country
and payment channel, so confirm the intended recurring method in the Paystack
dashboard before turning the dedicated feature flag on.

### AI cost tracking deployment notes

Enable `AI_COST_TRACKING_ENABLED=true` after the `AiCallRecord` migration is
deployed. Set an input and output price together for every active model; an
unknown model remains visible as `unpriced`. Only enable
`AI_COST_ENFORCEMENT_ENABLED=true` after supplying a monthly budget for every
model which may execute. Enforcement reserves the configured maximum output
before a provider call, so it may stop requests slightly early rather than
allowing an overage.

## Boundaries intentionally still enforced

- MCP global knowledge crawling remains disabled. The platform does not yet have
  end-to-end ownership metadata for shared crawled documents.
- A stored connector can report `format_validated` when no provider-specific
  probe exists; that is not a live integration guarantee.
- Private founder media never becomes shared knowledge merely because its
  requested visibility is broader. A separate review/promotion flow is required.
- Evaluation history reports unavailable rather than empty if the
  `EvaluationRunRecord` migration has not been applied or its integrity check
  fails. Do not represent the absence of a visible run as evidence that no run
  occurred.
- The MCP `skill_evaluate` tool uses the shared provider-backed evaluation service
  and fails closed when a reviewed artifact, provider key, valid cases, bounded
  `k`, or durable evidence storage is unavailable. It does not publish a pass
  score or certify a skill from a one-prompt or simulated result.
- `memory_search` is authenticated and owner-scoped. It is not a public MCP
  discovery capability, including for seeded operational records.
- Direct SkillOS Paystack pause/resume actions are unavailable. The subscription
  dashboard offers a hosted Paystack management handoff for supported payment
  updates and cancellation. Signed `subscription.not_renew` and
  `subscription.disable` events reconcile the resulting lifecycle; do not write
  local-only paused state or report a cancellation before provider confirmation.
- An agent execution left `running` after an unclean worker exit is marked
  failed on the Inngest retry and is not replayed automatically, because the
  provider call may already have completed. The owner must start a new run.
- SkillOS Assistant and user-guide feedback use database-backed
  `AssistantFeedbackRecord` storage. The `20261024145500_add_durable_assistant_feedback`
  migration is applied to the builder-designated temporary Neon database; run
  and verify migrations independently for every other database target before
  using feedback there. A stored response proves persistence, not that a human
  reviewed or acted on the feedback.
- Billing settings persist the owner's `UserSettings.alertQuotas` preference;
  the API does not claim an email was delivered. Owner-scoped invoice downloads
  support both PDF and text. Provider-backed billing lifecycle and delivery
  still require test-mode provider verification before enabling live billing.
- MCP workflow execution retains the `2025-03-26` handshake-based Streamable
  HTTP path. `/api/mcp` additionally supports modern stateless
  `2026-07-28` requests through the official MCP TypeScript SDK v2. The local
  suite tests both eras and the activation bridge; production deployment
  identity and authenticated live behavior still require a separate check.

## Current release checkpoint — 2026-10-24 20:56 UTC

**Status:** `INCONCLUSIVE` for full production release

**Owner:** Joshua Amani

**Repository:** For current branch, SHA, commits ahead/behind, and deployment status, see `/api/health` and `IMPLEMENTATION_LEDGER.md`. Tracked `codex/*` branch tips contain no commits missing from
`main`. Two archived build-check worktree records remain, but their saved
snapshots could not be restored; there is no worktree-only code currently
available to merge. Do not infer missing changes from those unavailable
snapshots.

### Current read-only production evidence

- At `2026-10-24T20:56:47Z`, public `/api/health` returned HTTP **207** with
  database and skill catalog operational, circuit breaker closed, and
  `casStorage=not_configured`; CAS was the only item in the degraded list.
- At the same timestamp, public `/api/mcp` returned HTTP **200** and advertised
  `stateless-streamable-http` with **49** registered tools. Discovery is not
  proof that all tools execute or that a workflow is isolated by tenant.
- An authenticated production skill activation succeeded in the prior recorded
  probe at `20:52:18 GMT`. The deployment's source SHA was not verified, so this
  does not prove that the live handler contains the current activation-gate
  commit or establish the result for other tools and tenants.
- The live production deployment SHA remains unverified. The unauthenticated
  GitHub deployments API was rate-limited and the GitHub CLI was unavailable.

### Implemented locally and verified in recorded checks

- Workflow execution uses Streamable HTTP, same-origin production routing, and
  short-lived tokens scoped to the workflow owner, organization, run, and
  allowed skill set. Local workflow/tenant tests cover the contract; a fresh
  authenticated production workflow run and wrong-tenant denial remain open.
- Agent response checkpoints, resume guards, durable assistant feedback,
  persistent quota-warning preferences, and PDF invoice generation are present
  in the current source. Agent checkpoint and assistant-feedback temporary-Neon
  checks are recorded in the audit history; the quota-preference Neon
  integration test is opt-in and was not recorded as run. PDF rendering has
  local test coverage. A real Anthropic run and Stripe/Paystack test-mode
  billing round trip have not been verified here.
- The fail-closed skill activation gate is on `main` at `eef296d` and passed
  route/helper tests plus an actual temporary-Neon denial probe. Production
  source identity remains unverified as described above.

### Remaining release gates

- Configure a dedicated CAS object store and verify write/read/digest behavior;
  its missing provider configuration is the current public health degradation.
- Verify the deployed commit, authenticated MCP read/write cases, activation
  denial for an unrelated owner, workflow execution and cross-tenant denial,
  provider-backed billing callbacks, and real agent-provider execution.
- Continue the exhaustive page, API, mock/placeholder, accessibility, error
  state, duplicate implementation, and scale audit. Local tests and anonymous
  discovery do not close those broader checks.

### Activation-gate acceptance recheck — 2026-10-25

- The shared gate already present at `eef296d` was checked against the approved
  fail-closed criteria. Both activation routes check database publication
  metadata before artifact fallback and preserve caller authorization,
  allowlists, and entitlements before quota reservation.
- `npm run test:mcp` now also runs a real PostgreSQL route-handler test in a
  uniquely named, loopback-only database. It applies the checked-in migrations,
  exercises both activation handlers with real Prisma, checks blocked metadata,
  insufficient scope, plan denial, verified registry-only fallback, and quota
  accounting, then drops only that disposable test database. The route tests
  invoke handlers in-process; they are not a deployed-network smoke test.
- On 2026-10-25, the combined suite passed: **32 SDK checks**, **37 MCP/helper/
  route tests**, and **1 real-PostgreSQL route-handler test**. `npx tsc --noEmit`,
  ESLint on the added TypeScript test, and `git diff --check` passed. No Neon or
  production data/configuration was changed during this recheck.
- The production deployment SHA and a fresh authenticated production activation
  remain unverified. The public CAS degradation and the broader user-surface,
  workflow, billing-provider, and agent-provider release checks remain open.

## Historical checkpoint — 2026-10-22 11:32 UTC (superseded)

**Status:** `INCONCLUSIVE` for production release

**Owner:** Joshua Amani

**As of:** 2026-10-22 11:32 UTC

**Source:** implementation commit `1c0fde2` on local
`codex/readiness-hardening`; not pushed or deployed.

### Verified locally

- `npm run test:all`: 534 Node tests passed, zero failed; SDK checks: 32 passed,
  zero failed. The SDK activation happy path ran against the local Docker
  database after the local registry sync.
- `npx eslint` on the changed health files and `npx tsc --noEmit` passed.
- `npm run build:local` passed, including Next production compilation and all
  112 static pages.
- The latest local registry sync created 54 canonical skill rows in the
  loopback Docker database. No production database was modified.
- MCP UI configuration examples and the browser's workflow/skill callers use
  `/api/mcp`. The background workflow client now uses Streamable HTTP with a
  short-lived workflow-owner token; local contract tests cover handshake,
  tool listing, wrong-owner rejection, and skill-scope rejection.
- Public health now reports an empty or unavailable database-backed skill
  catalog as degraded; admin health treats an unconfigured MCP runtime as
  degraded. The response exposes service state, not row counts.

### Observed in production, without credentials

At `2026-10-22T11:23:14.915Z`, `GET /api/health` returned `healthy`, with the
database connected, registry available, and no degraded services. The public
`GET /api/mcp` discovery response reported Streamable HTTP, 49 tools, zero
skills, and protocol `2025-03-26`. `GET /api/skills` returned an empty array.
These are anonymous discovery checks only; they do not verify activation,
owner authorization, tenant isolation, or workflow execution.

### Latest verification — 2026-10-24

At `2026-10-24T14:07:33.408Z`, public `GET /api/health` returned HTTP 207:
database, registry, and skill catalog were available; CAS storage was
`not_configured`. Public `GET /api/mcp` at `14:12:56 GMT` returned HTTP 200,
Streamable HTTP, 49 tools, and 54 packaged skill artifacts. Anonymous
`GET /api/skills` returned 52 ordinary-access records; a lookup for
`agentic_orchestrator` returned `403 FORBIDDEN`, consistent with an existing
enterprise-only row. The canonical skill detail route returned HTTP 200.

## MCP dual-protocol implementation checkpoint — 2026-10-25

**Status:** Implemented and locally verified on `main`; not pushed or deployed.

- `/api/mcp` retains the existing `2025-03-26` handshake route and adds the
  modern `2026-07-28` stateless route using the official
  `@modelcontextprotocol/server` SDK. The current 49-tool catalog is reused;
  each modern tool call bridges to the existing dispatcher so current caller,
  tenant, entitlement, quota, and tool behavior remain centralized.
- The modern bridge preserves authorization and request headers, strips modern
  routing headers before its internal legacy-dispatch call, and converts the
  internal JSON-RPC tool result into a protocol tool result. Origin validation
  remains in the route; the SDK handler does not authenticate or validate
  origins by itself.
- CORS preflight accepts the modern `Mcp-Method` and `Mcp-Name` headers while
  retaining the current remote-Bearer and configured-origin/session policies.
- Pinned `@modelcontextprotocol/server@2.4.0` as a production dependency and
  `@modelcontextprotocol/client@2.4.0` as a development dependency. No database
  migration or row change was needed for this protocol work.
- The local official SDK client negotiated the modern protocol, listed all 49
  tools, called `list_skills`, and rejected invalid `activate_skill` arguments.
  A modern method/name mismatch was rejected before tool dispatch. The real
  PostgreSQL test exercised blocked activation, authorization denial,
  entitlement denial, and verified registry fallback through both MCP
  protocol paths plus `/api/mcp/activate`.
- Verification on 2026-10-25: MCP suite passed 32 SDK checks, 37 MCP/helper/
  route tests, and 1 disposable PostgreSQL test. TypeScript, ESLint on changed
  files, the local production build (116/116 generated pages), and
  `git diff --check` passed. Temporary Neon and production data/settings were
  not changed.
- This is local source verification only. The production deployment SHA,
  authenticated live modern and legacy MCP calls, live tenant isolation, and
  health-banner status remain unverified. Do not claim public production MCP
  now supports the modern protocol until the code is deployed and probed.
These public checks do not verify owner-authorized activation or cross-tenant
isolation.

### Release blockers

- The local registry sync has not been run against the remote database. Do not
  infer missing skills from the anonymous count: plan filtering hides
  enterprise-only rows. `sync:registry` can replace canonical fields on
  matching rows, preserves selected operational fields, and does not delete
  rows; inspect any intended catalog changes before running it remotely.
- The owner API-key activation fix is in `main`. Production workflow endpoint
  resolution derives the same-origin `/api/mcp` route and ignores legacy
  runtime URLs; local workflow and health regression tests cover this. A fresh
  authenticated production activation and negative cross-tenant check remain
  unverified until the deployment is confirmed; never paste the API key into
  chat.
- Production health reported CAS storage as `not_configured` on 2026-10-24.
  Configure the intended R2 or S3-compatible bucket in Vercel and verify the
  health probe before claiming durable CAS storage is operational.
- Production Inngest, OAuth/account linking, billing-provider transactions,
  founder entitlements, and third-party connectors still require their own
  authenticated or provider-backed checks. Local tests do not certify them.
- Durable assistant-feedback storage and agent checkpoint/resume remain
  limited as described above; these must stay visibly unavailable or be
  implemented and verified before relying on them operationally.

## Environment variables for the current degraded services

This section names configuration required to clear the observed warnings. Put
production values in the Vercel project environment and local values in
`platform/.env.local`; never paste secret values into chat or commit populated
environment files.

### Production CAS storage warning

Production `/api/health` returned HTTP 207 with `casStorage=not_configured` on
2026-10-24. Configure exactly one durable provider. Cloudflare R2 is the
documented default; use a dedicated bucket and bucket-scoped credentials, kept
separate from founder private-media storage:

```dotenv
CAS_R2_ACCOUNT_ID=<Cloudflare account ID>
CAS_R2_BUCKET=<dedicated CAS bucket name>
CAS_R2_ACCESS_KEY_ID=<bucket-scoped access key ID>
CAS_R2_SECRET_ACCESS_KEY=<bucket-scoped secret access key>
CAS_R2_KEY_PREFIX=cas/
```

Alternatively, configure `CAS_S3_BUCKET`, `CAS_S3_ACCESS_KEY_ID`, and
`CAS_S3_SECRET_ACCESS_KEY`. `CAS_S3_REGION` defaults to `us-east-1`;
`CAS_S3_ENDPOINT` is needed for a non-AWS S3-compatible provider;
`CAS_S3_KEY_PREFIX` defaults to `cas/`; set `CAS_S3_FORCE_PATH_STYLE=true`
only when the provider requires it. Do not configure both provider families
without a deliberate fallback plan.

Local development currently reports `casStorage=local_only` and healthy, so
cloud CAS credentials are not required for local health. To test production-like
object storage locally, use a separate development bucket and the same variable
names; never share a writable production bucket with local development.

### MCP endpoint and workflow execution

Set `NEXT_PUBLIC_URL` to the application origin only, for example
`https://founderskillos.xyz` in Vercel and `http://localhost:3000` locally. Do
not include `/api/mcp`, a query, or a trailing application path in this value.
Production derives its own `/api/mcp` endpoint from this origin and ignores
`MCP_SERVER_URL`; the hosted platform gateway does not need `MCP_AUTH_TOKEN`.
The local platform workflow client requires
`MCP_SERVER_URL=http://localhost:3000/api/mcp` (or an equivalent loopback URL
ending in `/api/mcp`).

To enable real workflow execution, configure `WORKFLOW_EXECUTION_ENABLED=true`,
`WORKER_SECRET`, `AUTH_SECRET` (at least 32 bytes), and `OPENAI_API_KEY`. Vercel
also requires `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`. Local development
can use the Inngest dev server without those cloud keys. `WORKER_SECRET` and
provider keys are not required while the workflow flag is false. The standalone
HTTP/SSE runtime separately requires `MCP_RUNTIME_PORT` and `MCP_AUTH_TOKEN`;
those variables do not configure the hosted `/api/mcp` gateway.

### Other feature-specific credentials

These do not clear the current CAS warning. Configure only when enabling the
corresponding feature:

| Feature | Variables |
| --- | --- |
| Sign-in | `AUTH_SECRET`; at least one provider pair, `GITHUB_ID` + `GITHUB_SECRET` or `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`; set provider callbacks to the deployed `/api/auth/callback/<provider>` URL |
| Persisting connector credentials | `CONNECTOR_ENCRYPTION_KEY` (64 hexadecimal characters); distinct per environment |
| Founder private media | `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`; separate bucket from CAS |
| Agent-seat provider calls | `ANTHROPIC_API_KEY`; `OPENAI_API_KEY` is needed for workflow model steps and photo/voice features |
| Evidence-backed web search | `TAVILY_API_KEY` |
| Transactional email | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`; `SALES_INBOX_EMAIL` for sales/contact routing |
| Billing | Choose Stripe (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, configured price IDs) or Paystack (`PAYSTACK_SECRET_KEY`, currency and matching plan/amount IDs); keep billing disabled until provider callbacks are tested |
| Shared cache | `REDIS_URL` or both `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; optional |

The checked local `.env` and `.env.local` have non-empty database, auth,
OAuth, connector-encryption, OpenAI/Anthropic, Inngest, and MCP endpoint values.
Presence does not establish that a provider accepts a key or has quota. The
local MCP endpoint and public URL match the expected loopback configuration;
`WORKER_SECRET` is absent and `WORKFLOW_EXECUTION_ENABLED` is not true. No
secret values were displayed or recorded.

### Verification checkpoint — 2026-10-24 14:45 UTC

- Local `GET /api/health`: HTTP 200, healthy, database connected,
  `casStorage=local_only`.
- Production `GET /api/health`: HTTP 207, degraded, database connected,
  `casStorage=not_configured`; CAS is the only service in the public degraded
  list at this check.
- Local and production `GET /api/mcp`: HTTP 200 and the
  `stateless-streamable-http` gateway responded. These anonymous checks do not
  prove authenticated activation, a workflow run, or tenant isolation.
- Authenticated production admin health could not be checked in this pass.
  If it still reports an invalid MCP endpoint after the deployed code uses the
  same-origin resolver, verify Vercel `NEXT_PUBLIC_URL` is the exact HTTPS
  origin and redeploy. Do not point the production workflow client at the old
  SSE runtime.

### Current repository-loaded database check — 2026-10-25

- Read-only `npx prisma migrate status` against the `.env` target reported all
  **35** checked-in migrations applied and the schema up to date.
- Read-only Prisma counts on that target reported **54** skill rows, **54**
  published skill rows, and **6** connector catalog rows. This confirms the
  current environment target is populated; it does not prove the public
  deployment points at this target or identify it as the future reset database.
- No database rows, migrations, provider settings, or deployments changed in
  this check.

### Latest local verification — 2026-10-25

- The Agent Passport model-provenance registry now requires a verifiable Ed25519
  certification receipt. Placeholder signatures are rejected; custom
  certification signs a canonical manifest and exposes the public key needed
  for independent verification. Batch anchoring and checkpoint verification
  fail closed for unverifiable manifests. Regression coverage is in
  `src/lib/agent-passport/model-provenance.test.ts`; commit `aaf3297`.
- `npm run test:all` completed **1,009 tests: 1,000 passed, 0 failed, 9
  skipped**, and the SDK suite completed **32/32**. TypeScript, changed-file
  ESLint, and `git diff --check` passed. The skipped tests are explicit
  provider/hosted-database checks and are not treated as production proof.
- For current local SHA, commits ahead, and inventory counts, see `/api/health` and `IMPLEMENTATION_LEDGER.md`; no
  unapproved push, deployment, provider-setting change, or database write was made. All
  named local readiness/workflow branches contain no commits absent from
  `main`, and only the main worktree remains.
- The authenticated production legacy `system_health` canary is read-only and
  passed (HTTP 200, platform owner/Enterprise, 49 tools). Production discovery
  still advertises only `2025-03-26`; a direct `2026-07-28` request returned
  HTTP 400. Public health remains HTTP 207 with CAS storage not configured.
  Activation, writes, quota mutation, wrong-tenant denial, modern deployment,
  and CAS durability therefore remain release gates.

### Dashboard catalog truthfulness — 2026-10-25

- The dashboard no longer falls back to a remembered skill count or tier count
  when the live registry read is empty. `src/lib/catalog-summary.ts` derives
  both values from the returned records and reports an explicit empty state.
- Regression tests cover empty and populated registry results. The focused
  tests, TypeScript, changed-file ESLint, and the local production build
  (116/116 routes) passed. No database, provider setting, or deployment
  changed.

- Marketplace marketing copy no longer claims an unverified “world's first”
  position or “Free forever” access. It now uses ordinary-access wording that
  matches the entitlement model.
- Documentation copy no longer advertises a fixed eight-tool MCP surface or an
  unverified “14+ AI tools” compatibility count. It points readers to the live
  tool inventory and MCP-compatible clients, and distinguishes local protocol
  support from deployed protocol evidence.
- The SDS reference page now describes the generated minimum-count and
  structural rules without claiming that static validation proves semantic
  quality or model behavior.

### Public production route sweep — 2026-10-25

- Read-only GET checks returned HTTP 200 for the homepage, marketplace,
  canonical skill detail, connectors, pricing, documentation, changelog,
  support, contact, start, privacy, terms, community, and public skills,
  connectors, and MCP APIs.
- Both legacy marketplace skill paths returned the expected HTTP 307 redirect
  to `/skills/agentic-orchestrator`; the canonical route returned HTTP 200.
- `/api/health` returned HTTP 207 because CAS remains degraded. No route in
  this sweep authenticated, activated a skill, changed quota, or tested tenant
  isolation.

### Cross-project verification — 2026-10-25

- On local `main` commit `c0ea1bc`, repository-wide ESLint and TypeScript
  passed, the local production build generated **116/116** routes, registry
  integrity matched **54** skills, the **65-file** mirror matched, SDS generated
  artifacts were in sync, SDS spec lint passed with zero errors and warnings,
  documentation propagation passed, and `git diff --check` passed.
- The SDS checker changed generated timestamps only; those changes were
  restored and were not committed.

### MCP evaluation execution and schema export — 2026-10-25

- `skill_evaluate` is implemented through the shared evaluation service used by
  the authenticated admin evaluation route. It requires an active database
  skill, a matching verified packaged artifact, a configured real Anthropic or
  OpenAI provider, bounded `k` (3–5), validated cases, and durable evidence
  storage. Results are behavioral evidence only and do not publish, approve, or
  certify a skill.
- The MCP path requires `platform_owner` or `admin` plus an admin-capable scope
  (`full`, `admin`, or `mcp:admin`), returns a summary rather than raw trial
  output, and reports secondary admin-audit-log availability separately.
- Evaluation receipts now use the provider-returned model identifier; failed
  calls are recorded as `unresolved` rather than claiming a configured alias.
- The schema exporter now handles the typed MCP declaration and generated
  descriptions. The checked-in manifest was regenerated from **45** stale tools
  to **49** registered tools.
- Verification: `npm run test:all` **1,018 total / 1,009 passed / 0 failed / 9
  skipped**; SDK **32/32**; `npm run test:mcp` **32 SDK checks, 37 MCP/helper/
  route checks, and one disposable PostgreSQL integration check passed**;
  TypeScript, changed-file ESLint, MCP inventory, schema export, and diff checks
  passed.
- This is local verification only. No hosted provider call, production MCP
  evaluation, production database write, Vercel setting, or deployment was
  performed in this batch. CAS configuration and authenticated production
  modern/legacy tool, tenant, quota, and provider checks remain release gates.
