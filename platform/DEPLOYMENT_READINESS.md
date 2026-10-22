# SkillOS Labs Inc deployment readiness

This is a configuration checklist, not a claim that any provider is funded or
live. Features fail closed when their corresponding entries are absent.

## Free or existing-platform configuration

| Capability | Required setup | Status to verify after deploy |
| --- | --- | --- |
| Database and migrations | Neon `DATABASE_URL`; run `prisma.ps1 migrate deploy` from `platform` | `prisma migrate status` says up to date |
| Authentication | Auth secret plus GitHub/Google OAuth callback configuration | Sign-in succeeds for a consented test account |
| Connector credentials | A 64-hex-character `CONNECTOR_ENCRYPTION_KEY` | Store then explicitly test one connector credential |
| MCP client configuration | User signs in through supported MCP OAuth, or configures a user-scoped SkillOS Labs Inc API key in the client | Imported configuration contains no service secret and a real client completes an authenticated `list_skills` call |
| MCP protocol compatibility | Current workflow client and `/api/mcp` use the `2025-03-26` handshake-based Streamable HTTP revision | The checked-in SDK handshake and `tools/list` test passes; the `2026-07-28` stateless protocol still needs a separate compatibility test before claiming support for modern-only clients |
| Workflow safety gate | `WORKFLOW_EXECUTION_ENABLED=true`, `WORKER_SECRET`, `MCP_SERVER_URL=https://<deployment>/api/mcp`, Auth.js signing secret, `OPENAI_API_KEY`, and production Inngest event/signing keys | An approval-required workflow records `awaiting_approval`; a worker run is tested with the owning user's entitlement and a cross-tenant denial |
| Private media storage | Cloudflare R2 bucket, bucket-scoped Object Read/Write token, and documented CORS | A small JPEG uploads and remains owner-bound |

## Services that may need credits or paid plans

| Capability | Provider | Required configuration | Do not claim live until |
| --- | --- | --- | --- |
| Evidence-backed web research | Tavily | `TAVILY_API_KEY` | MCP `research_query` returns real evidence for a test question |
| Photo analysis and voice transcription | OpenAI | `OPENAI_API_KEY`, optional `OPENAI_VISION_MODEL` | One private photo and one short voice note reach `ready` |
| Skill Studio extraction and workflow model steps | OpenAI, Anthropic, Gemini, Mistral, or OpenRouter | At least one provider key with available quota | A manually approved test run completes without a simulated response |
| Agent-seat execution | Inngest and Anthropic | Production Inngest event/signing keys and `ANTHROPIC_API_KEY` | Create an owner-scoped agent seat, dispatch one run, verify terminal status and output; pause takes effect after the current provider call, and resume restarts from original input because no checkpoint is stored |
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
- The MCP `skill_evaluate` tool is intentionally `UNAVAILABLE`. It does not run
  a one-prompt model call or publish a pass score until reviewed per-skill
  benchmark packs and durable evidence are available through that surface.
- `memory_search` is authenticated and owner-scoped. It is not a public MCP
  discovery capability, including for seeded operational records.
- Paystack pause/resume is unavailable. The provider disable operation is
  reconciled as cancellation, and SkillOS does not retain the provider email
  token required by enable/disable calls. Billing settings report these actions
  as unavailable; do not write local-only paused state.
- An agent execution left `running` after an unclean worker exit is marked
  failed on the Inngest retry and is not replayed automatically, because the
  provider call may already have completed. The owner must start a new run.
- SkillOS Assistant feedback currently writes to a runtime-local log file. A
  successful write is not durable across serverless instances or deployments;
  add database-backed storage before relying on feedback for product decisions.
- Billing preference updates are unavailable until they have durable storage.
  The API returns `PREFERENCES_NOT_SUPPORTED` rather than reporting a no-op as
  saved. Invoice list downloads use text; PDF generation is not ready.
- MCP workflow execution is verified against the `2025-03-26` handshake-based
  Streamable HTTP protocol. Modern-only clients using `2026-07-28` are not
  verified by this implementation; do not describe all MCP client versions as
  compatible until the dual-era protocol path is implemented and tested.
