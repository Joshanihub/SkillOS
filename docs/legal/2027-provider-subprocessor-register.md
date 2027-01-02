# SkillOS Labs — 2027 Provider and Subprocessor Register

**Review date:** 2 January 2027  
**Status:** Engineering inventory. Vendor role, contract, region and transfer status remain unverified unless explicitly stated.  
**Do not treat this file as a final public subprocessor notice.** Confirm it against live production configuration and signed vendor terms before publication.

This register is a code-derived starting point. Whether a provider acts as a processor, independent controller, joint controller, or another role depends on the actual purpose, contract, and relationship—not on the product name alone.

| Provider / service | Confirmed code purpose | Data categories that may be disclosed | Likely role to assess | Region / transfer facts | Contract and controls to verify |
| --- | --- | --- | --- | --- | --- |
| GitHub | OAuth sign-in; linked identity and code/registry integrations | Provider account ID, name, email when supplied, avatar, handle; any content expressly sent through a GitHub integration | Identity provider / independent controller for its own service; role for any integration-specific content must be assessed | Country and support-access locations not established by repository | OAuth terms, DPA applicability, identity data retention, account unlinking, subprocessors |
| Google | OAuth sign-in; Gemini model provider | OAuth profile data; prompts, context and outputs for Gemini requests | Identity provider and AI processor/controller role depending on the service and terms | Destination and processing region not established by repository | Google Cloud/Gemini product-specific terms, DPA, model training, retention, region and support access |
| Anthropic | AI model provider | Prompts, system context, user-provided content, outputs and request metadata | AI processor/controller role to be confirmed | Not established by repository | DPA, product/plan terms, retention and training settings, subprocessors, destination and deletion |
| OpenAI | AI model provider and audio transcription endpoint | Prompts/context/outputs; user-selected audio/video and resulting transcript for transcription | AI processor/controller role to be confirmed | API endpoints are called over HTTPS; storage/processing jurisdiction not determined by source code | API-specific DPA, training use, retention, abuse monitoring, regional processing, subprocessors and deletion |
| Mistral | AI model provider | Prompts, context, outputs and request metadata | AI processor/controller role to be confirmed | Not established by repository | DPA, model-training terms, retention, region, subprocessors and deletion |
| OpenRouter | AI model routing / provider adapter | Prompts, context, outputs and request metadata; onward routing may involve the selected underlying model provider | Routing service and possible downstream provider; role must be mapped per route | Actual underlying model destination can vary; not established by repository | Routing/provider transparency, approved model allowlist, downstream terms, training use, region, logging, onward-transfer controls |
| Tavily | Search/retrieval for Answer Studio | User search query and request metadata; retrieved source snippets and links are returned to SkillOS | Search service processor/controller role to be confirmed | Not established by repository | DPA, query retention/use, region, subprocessors, deletion and transfer basis |
| PostHog Cloud | Browser analytics and server-side funnel events when configured and consented | Pageview URL, campaign attribution, pseudonymous internal user identifier, funnel event metadata; no name/email is intentionally included in server event payloads | Analytics processor/controller role to be confirmed | Client default is `https://us.i.posthog.com`; `NEXT_PUBLIC_POSTHOG_HOST` can override it. Confirm actual production host and project region. | DPA, data residency/project region, retention, feature flags/other SDK requests, subprocessors, deletion, consent enforcement |
| Resend | Transactional email delivery | Recipient email/name, email template payload and operational message metadata | Email processor/controller role to be confirmed | Not established by repository | DPA, sending region, retention, support access, subprocessors and deletion |
| Inngest | Asynchronous email/event dispatch and workflow/event orchestration | Event payloads can include recipient details, notification payloads, workflow identifiers and event metadata | Processor role to be confirmed for hosted orchestration | Not established by repository. A source comment describes 30-day event-history retention; validate actual configuration. | DPA, event retention, region, replay/inspection access, subprocessors, deletion, secrets handling |
| Stripe | Billing, subscription, payment and invoice integration | Billing identifiers, transaction references, subscription details, invoice and payment status; precise payment-field flow must be checked | Payment provider / independent controller or processor depending on activity | Not established by repository | DPA and controller terms, payment data scope, regional transfers, tax/invoice retention and deletion |
| Paystack | Billing, checkout, payment verification, refunds and webhooks | Customer and transaction identifiers, references, plan/amount/currency, verification/refund records | Payment provider / independent controller or processor depending on activity | Not established by repository | DPA and controller terms, payment data scope, regional transfers, webhook security, refund/invoice retention |
| PostgreSQL / configured database provider | Platform account, workflow, answer, recording, billing, audit and other application data persistence | Account data, settings, prompts/answers, recordings/transcripts, workflow inputs/outputs, connector metadata, billing and audit data | Hosting/database processor to be confirmed | Repository config uses `DATABASE_URL`; repository material references Neon, but active production vendor, region, backups and support access are unverified | DPA, region, backups/replicas, retention, encryption, access, incident commitments, deletion and restore processes |

## Required production verification

For every row that is active in production, record:
1. Legal vendor name and contracting entity.
2. Exact product/plan and account/project.
3. Processing role and documented instructions/purpose.
4. Data categories and whether sensitive, children’s or high-impact data is allowed.
5. Primary processing, storage, backup, disaster-recovery and support-access countries.
6. Lawful transfer route and completed risk assessment, where required.
7. Executed DPA / appropriate safeguard / standard clauses, with version and date.
8. Subprocessor list and how material changes are reviewed.
9. Prompt, upload, output, telemetry and log retention; model-training and human-review settings.
10. Data-subject request support, deletion/exit procedure, incident-notification deadline, audit rights and contract termination controls.
11. For AI providers established outside Kenya, evidence of a designated Kenya representative/contact point for the ODPC and data subjects, or documented alternative arrangements.

## Runtime publication rule

The public Privacy Notice must list only the services actually active for the relevant deployment and must describe configurable alternatives accurately. A provider appearing in the repository does not prove it is active in production. A provider's global brand or API hostname does not establish the country in which a specific customer's data is processed.

Do not mark vendor, region, DPA or transfer controls as verified until documentary evidence has been reviewed and recorded.
