# SkillOS Labs — 2027 Legal and Privacy Compliance Register

**Review date:** 2 January 2027  
**Repository reviewed:** `Joshanihub/SkillOS`, branch `main` as the baseline for this review  
**Status:** Engineering and legal-readiness assessment — **not a legal opinion and not evidence of completed compliance**  
**Publication status:** Internal working document. Do not describe SkillOS as legally compliant, certified, registered, or approved on the basis of this assessment.

## 1. Executive assessment

SkillOS is a multi-component open-source repository and a hosted AI platform. The hosted platform processes account identifiers, user prompts and outputs, AI-provider credentials, workflow definitions and execution traces, connector metadata, support requests, billing records, analytics events, and (when submitted) audio/video for transcription.

The existing Privacy and Terms routes explicitly identify themselves as pre-production drafts. They should remain visibly marked as drafts until the outstanding legal-entity, vendor, transfer, retention, rights-handling, and counsel-review items below are resolved.

The highest-priority 2027 issue is the Kenya Office of the Data Protection Commissioner (ODPC) **Guidance Note on Artificial Intelligence**, dated 11 November 2026. It applies the Data Protection Act to AI processing involving personal data of people located in Kenya and identifies AI developers, deployers, providers and organisations procuring AI-as-a-service as in-scope actors, subject to the facts of each deployment. It calls for privacy-by-design, lawful-basis analysis, high-risk DPIAs, vendor due diligence, processor agreements, cross-border transfer assessment, and controls for agentic systems. The ODPC describes the note as a minimum standard for AI processing. See the official [ODPC AI Guidance Note](https://www.odpc.go.ke/wp-content/uploads/2026/11/GUIDANCE-NOTE-ON-ARTIFICIAL-INTELLIGENCE-.pdf).

This repository contains agentic workflow and external-tool functionality, configurable offshore AI inference, and user-generated content. A privacy review limited to cookies would therefore be inadequate.

## 2. Confirmed product facts from repository inspection

The following statements are supported by source code or repository documentation inspected during this review:

- Account sign-in supports GitHub and Google through Auth.js. Account records contain identifiers and profile details such as name, email, image/avatar, GitHub handle, and linked provider account identifiers.
- Model-provider adapters support Anthropic, Google Gemini, OpenAI, Mistral, and OpenRouter. A resilient fallback adapter may route a request to a configured alternative provider. Users may also store a personal provider credential (BYOK); connector credentials are encrypted before storage.
- The transcription endpoint accepts authenticated, user-selected audio/video uploads up to 10 MB and sends them to OpenAI's transcription endpoint using `gpt-4o-mini-transcribe`. The route does not intentionally persist the media to the SkillOS database or filesystem; provider-side processing and retention are separate questions.
- Answer Studio sends search queries to Tavily. The application attempts to store the question, retrieved excerpt summaries, source links and limitations in answer history.
- Browser analytics use PostHog when configured. The client defaults to `https://us.i.posthog.com` unless `NEXT_PUBLIC_POSTHOG_HOST` overrides it. Campaign attribution is stored in `skillos_attr` for 60 days. The platform also has server-side funnel events.
- Transactional email uses Resend, with Inngest as the asynchronous event path when configured. A source comment describes 30-day Inngest event-history retention; that vendor setting must be confirmed against the live account and contract.
- Billing integrations include Stripe and Paystack.
- The platform uses PostgreSQL through `DATABASE_URL`; repository material references Neon, but the active production provider, account, hosting region, backup region and support-access locations must be verified from deployment configuration.
- An authenticated account-data export endpoint exists at `GET /api/user/data-export`. The 2027 review adds linked identity-provider metadata and first-touch attribution to the export and increments its export version to 2. It deliberately excludes credentials, tokens, encrypted connector payloads, private signing keys and designated internal administrator audit records.
- The privacy notice states that full account deletion, answer-history deletion, recording deletion and configurable retention are not available in the reviewed build. Do not state that these capabilities exist until implementation and tests prove otherwise.
- The root `LICENSE` is a scope notice. It maps Apache-2.0 components separately from the platform's BSL 1.1 licence. The platform BSL parameter block and CLA approval process are explicitly pending legal approval.

## 3. Legal framework and applicability screen

Applicability depends on the data subjects, entity, service, processing purpose, commercial thresholds and geography. Do not claim that every law below applies to every SkillOS user or every deployment.

### 3.1 Kenya — primary baseline for Kenyan data subjects and operations

1. **Data Protection Act, 2019 (Cap. 411C) and 2021 Regulations.** The statutory framework includes lawful, fair and transparent processing, purpose limitation, data minimisation, accuracy, storage limitation, security, data-subject rights, DPIAs for high-risk processing, processor agreements, breach handling and restrictions on transfers outside Kenya. The ODPC lists the Act and the General, Registration, and Complaints Handling and Enforcement Regulations on its [official legal framework page](https://www.odpc.go.ke/data-protection-laws-kenya).
2. **Registration.** Section 18 and the Registration Regulations establish registration requirements subject to prescribed thresholds and exemptions. The ODPC's AI guidance specifically directs AI developers, deployers and operators processing personal data of people in Kenya to assess and complete controller/processor registration as applicable. **SkillOS registration status and registration category are unknown.** Confirm whether SkillOS Labs Inc is required to register as a controller, processor, or both, and obtain evidence before making any public registration claim.
3. **ODPC Guidance Note on Data Protection Policies (July 2026).** Review the policy against its requirements for lawful-basis documentation, roles, rights, complaints, data lifecycle, retention/disposal, records of processing, vendor management, data sharing, cross-border transfers, DPO arrangements and cookies. Official document: [ODPC Guidance Note for Data Protection Policies](https://odpc.go.ke/wp-content/uploads/2026/07/ODPC-%E2%80%93-Guidance-Note-for-Data-Protection-Policies.pdf).
4. **ODPC Guidance Notes for Cross-Border Data Transfers (2026).** Before relying on safeguards, document the transfer purpose, data categories, recipient roles, destination jurisdictions, security measures, onward-transfer restrictions, rights handling, audit, breach notification, termination/deletion, and appropriate legal instrument. Complete and retain a transfer-risk assessment where required. The Guidance Note states that transfer of sensitive personal data requires explicit data-subject consent and confirmation of appropriate safeguards; determine whether any SkillOS features collect sensitive data and prohibit such transfer until the statutory conditions are met. Official document: [ODPC Cross-Border Transfer Guidance](https://odpc.go.ke/wp-content/uploads/2026/09/ODPC-%E2%80%93-Guidance-Notes-for-Cross-border-Data-Transfers.pdf).
5. **AI and agentic-system controls.** Determine and document lawful basis per AI processing purpose; disclose AI processing clearly; assess whether each provider is a processor, controller or joint controller; execute compliant DPAs where required; verify subprocessor/training-use terms; assess offshore inference as a cross-border transfer even when transient; and conduct a DPIA where the processing is likely to create high risk. For agentic functions, document permissions, data/system access, human approval for high-impact or irreversible actions, interruption and rollback, prompt-injection/tool-compromise controls, and tamper-evident action/approval logs. Official document: [ODPC AI Guidance Note (November 2026)](https://www.odpc.go.ke/wp-content/uploads/2026/11/GUIDANCE-NOTE-ON-ARTIFICIAL-INTELLIGENCE-.pdf).
6. **Data-subject access timing.** The Data Protection (General) Regulations, 2021, regulation 9(4), provides a seven-day period for an access request. The same Regulations set different periods for other request types. The current export endpoint is useful, but it does not alone prove every rights request is handled end-to-end. See the [official General Regulations PDF](https://www.odpc.go.ke/wp-content/uploads/2024/03/THE-DATA-PROTECTION-GENERAL-REGULATIONS-2021-1.pdf).

### 3.2 European Union / EEA — conditional

Where GDPR territorial scope is met (including offering services to or monitoring people in the EU/EEA), provide the required controller identity/contact, processing purposes and lawful bases, recipients, international-transfer safeguards, retention or criteria, rights and complaint routes, consent withdrawal, and applicable automated-decision information. Cookie/device-storage rules under the ePrivacy framework must be assessed separately; strictly necessary storage is treated differently from optional analytics or advertising storage.

The EU AI Act is not a single 2027 go-live date. Prohibitions and AI literacy obligations have applied since 2 February 2025; GPAI-related obligations since 2 August 2025; general application began 2 August 2026. Following the 2026 amendment, certain Annex III high-risk rules apply from **2 December 2027**, while high-risk AI embedded in regulated products has a later date of **2 August 2028**. Classify each SkillOS intended purpose and role before asserting applicability. Official references: [EUR-Lex consolidated AI Act](https://eur-lex.europa.eu/eli/reg/2024/1689) and [European Commission AI Act timeline](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai).

### 3.3 United Kingdom — conditional

Where UK GDPR / PECR scope is met, map the UK Data (Use and Access) Act 2025 changes onto current processing and cookie practices. As of 19 June 2026, the ICO says the data-protection complaints requirements are in force: provide a clear route to complain, acknowledge a complaint within 30 days, investigate appropriately and communicate the outcome. This is a separate internal complaints process, not a replacement for statutory rights or the ICO complaint route. Official source: [ICO — complaints law now in force](https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2026/06/new-data-protection-complaints-law-now-in-force/).

### 3.4 California / United States — conditional

The CCPA/CPRA applies only if the business and processing meet its statutory scope and thresholds. Do not add universal CCPA promises without verifying entity revenue, processing/consumer thresholds, business model, and exemptions. California's ADMT regulations became operative on 1 January 2026. A covered business using ADMT for a significant decision before 1 January 2027 was required to comply no later than 1 January 2027; use beginning on or after that date must comply when used. Screen this only if SkillOS is a covered business and its actual use meets the regulatory definition of a significant decision. See the [CPPA adopted regulations](https://cppa.ca.gov/regulations/pdf/ccpa_statute_eff_20260101.pdf) and [CPPA regulations page](https://cppa.ca.gov/regulations/).

## 4. High-priority engineering findings

| ID | Finding | Required action | Status |
| --- | --- | --- | --- |
| PRIV-01 | Server-side PostHog funnel events were dispatched without checking analytics consent, DNT or GPC. | Gate server events and server-side attribution on the same consent and opt-out signals as the browser. | Implemented on review branch; tests pending. |
| PRIV-02 | Existing PostHog instance was not explicitly opted out when a visitor withdrew consent. | Call the PostHog opt-out API on withdrawal/GPC/DNT and support re-opt-in only after renewed consent. | Implemented on review branch; browser verification pending. |
| PRIV-03 | Cookie inventory script printed a fixed zero-tracking conclusion independent of environment. | Report observed scripts/cookies and configured analytics state; do not generalise a route-specific test into a universal claim. | Implemented on review branch; run pending. |
| PRIV-04 | Consent cookie policy version was 1 despite a material notice/control revision. | Increment the policy version so visitors with an old record are asked again. | Implemented on review branch. |
| PRIV-05 | Privacy notice did not sufficiently describe AI provider routing and overseas processing. | Add purpose/data categories, provider list, fallback routing and clear transfer/contract-status qualifications. | Drafting. |
| PRIV-06 | Vendor destination countries, contractual roles, DPA status, training use and deletion/exit commitments are not established by repository code. | Complete and maintain the subprocessor register from executed contracts and vendor dashboards; do not infer location from a vendor's brand. | Open blocker. |
| PRIV-07 | Account export exists; complete deletion and retention controls are not confirmed. | Define and implement a per-category retention/deletion schedule, legal holds, backup expiry and operational rights-request workflow. | Open blocker. |
| PRIV-08 | AI processing lacks a located, approved DPIA/transfer assessment in the reviewed repository. | Complete DPIA screening and transfer assessments per model/provider, feature and destination; refresh on material changes and at least annually for high-risk systems. | Open blocker. |
| PRIV-09 | Entity identity, registered address, ODPC registration, DPO/contact designation and applicable jurisdictions are not confirmed in the repository. | Confirm corporate particulars and statutory role with counsel; update public notices only from verified records. | Open blocker. |
| LIC-01 | BSL parameters in `platform/LICENSE` are pending legal approval. | Keep official BSL text unchanged; obtain written approval for licensor, Licensed Work, Additional Use Grant, Change Date and Change License before enforcement or representation. | Open blocker. |
| LIC-02 | No approved CLA or verified acceptance evidence system exists. | Keep CLA enforcement disabled until counsel, durable signer evidence and failure-mode tests are complete. | Open blocker. |

## 5. Release blockers before describing the hosted platform as production-ready for regulated personal data

- Confirm the legal contracting entity, jurisdiction of incorporation, registered address, privacy contact, DPO/representative decision, and ODPC registration obligations/status.
- Determine the controller/processor/joint-controller role for each hosted product feature and tenant arrangement.
- Complete an inventory of every active production provider, region, support-access country, subprocessor and onward transfer.
- Review and execute DPAs / appropriate safeguards and transfer instruments with each relevant processor; verify whether provider prompts, uploads, outputs or metadata may be used for model training.
- Complete AI DPIA screening, full DPIAs for high-risk processing, and documented transfer-risk assessments as required.
- Publish a category-specific retention schedule and implement deletion workflows, including backups, event logs, derived data, model-provider deletion paths and legal holds.
- Establish and test a data-subject request and complaint workflow with ownership, identity verification, statutory deadlines, escalation, record keeping and appeal/ODPC information.
- Validate the cookie/analytics implementation in a clean browser against no-consent, essential-only, analytics-opt-in, withdrawal, re-consent, DNT and GPC scenarios in both provider-configured and provider-unconfigured deployments.
- Obtain counsel approval for public Terms, Privacy Notice, DPA, BSL parameters and CLA before removing draft warnings or representing them as approved.

## 6. Licensing guardrails

Do not perform a global `2026` → `2027` replacement. Dates inside changelogs, specifications, vendor SDK defaults, release evidence and third-party licence text are not legal-policy years.

Keep the official Apache-2.0 and BSL 1.1 text intact. The root `LICENSE` is a repository-scope notice. The BSL parameter block and CLA checklist are explicitly unapproved. A calendar-year update does not supply the legal decisions or authority required to complete them.

## 7. Verification record

This document records repository inspection and source research only. It is not a substitute for:
- running the platform unit, integration, end-to-end and production-like tests;
- checking actual production environment values and the current hosting/database/vendor dashboards;
- reviewing executed contracts, DPAs, transfer instruments and vendor data-processing terms;
- legal review by counsel qualified for each applicable jurisdiction; or
- sign-off by the responsible controller and engineering owner.

**Do not mark an item complete solely because code, a policy draft or a test fixture exists. “Implemented” is not “verified”, and “verified in a test environment” is not “legally approved”.**
