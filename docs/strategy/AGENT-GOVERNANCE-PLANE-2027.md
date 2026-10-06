# SkillOS Labs Inc Agent Governance Plane — 12-month strategy

Status: **strategy draft; no market claim or external integration is implied by this document.**

## Thesis

SkillOS Labs Inc should become the **evidence-native authorization plane for agents**.

Agent platforms will continue to differentiate through model quality, user experience, execution speed, and specialized tools. SkillOS Labs Inc should not attempt to replace those surfaces. Its defensible job is to answer, across any agent and any tool:

> Who authorized this action, for what purpose, on which data, within which limits, using which versioned policy, and what evidence proves the result?

This is a dependency-worthy primitive only if it is portable, fast, independently verifiable, and more useful than each platform rebuilding it privately.

## Market observation, not a claim

Higgsfield demonstrates a useful product lesson: a focused multi-model execution surface can make many underlying providers feel like one product. Its public materials describe API access across creative models and an agentic workspace that routes work across models, assets, skills, and tools. Versine demonstrates the complementary gap: an agent needs a delegated, user-approved way through authentication rather than access to a password.

SkillOS Labs Inc should sit below both patterns. A creative platform, coding agent, research agent, enterprise workflow tool, or internal agent can keep its interface and still call SkillOS Labs Inc for authorization, evidence, and policy decisions.

Do not try to make Higgsfield “depend” on SkillOS Labs Inc by force. Build an open capability that gives a Higgsfield-like customer a concrete advantage: safe delegated creative-generation access, budget limits, provenance receipts, rights/policy checks, and an enterprise audit record. Adoption—not lock-in—is the dependency.

## The product: Agent Passport + Evidence Gateway

### 1. Agent Passport

A short-lived, signed delegation issued by a human or organization. It is not an identity provider and it is not a model API key.

Minimum claims:

```json
{
  "issuer": "SkillOS Labs Inc organization ID",
  "subject": "human or service principal ID",
  "agent": { "id": "registered agent ID", "client": "MCP/SDK client ID" },
  "purpose": "human-readable delegated task",
  "capabilities": ["creative.generate", "repository.read"],
  "resources": ["project:campaign-42", "connector:higgsfield"],
  "constraints": {
    "expiresAt": "RFC 3339 timestamp",
    "maxSpend": { "currency": "USD", "amount": "decimal" },
    "maxActions": 25,
    "humanApprovalRequired": ["publish", "transfer_funds"]
  },
  "policyVersion": "immutable policy hash",
  "delegationChain": ["signed parent delegation references"]
}
```

Verification must be local and deterministic where possible: signature, expiry, audience, revocation epoch, constraints, and policy hash. A network lookup may enrich status but must not silently turn unavailable evidence into approval.

### 2. Capability Decision API

Every agent invokes a narrow, typed decision before a consequential tool call:

```text
authorize(action, resource, intent, passport) -> ALLOW | DENY | REQUIRE_APPROVAL | INCONCLUSIVE
```

`ALLOW` returns a one-time or short-lived execution grant. `DENY`, `REQUIRE_APPROVAL`, and `INCONCLUSIVE` all block execution by default. The gateway records a signed decision receipt with the exact policy and passport fingerprints.

### 3. Evidence Receipt

Every executed action produces an append-only receipt that links:

- authorization decision and policy hash;
- tool/provider request fingerprint, not plaintext secrets or unnecessary user content;
- model and model configuration identifiers when present;
- result artifact reference and integrity hash;
- human approval reference when required;
- outcome state: `COMPLETED`, `FAILED`, `NOT_EXECUTED`, or `INCONCLUSIVE`.

Receipts make audit portability possible. They do not prove that a model output is correct; they prove what was authorized, attempted, observed, and retained.

### 4. Skill Manifest v2

Current prose skills are useful guidance but are not a durable agent-control contract. Each published skill should gain a separately versioned, machine-readable manifest:

```yaml
skill: security-review
version: 2.0.0
inputs: [repository_read]
allowed_actions: [repository.read, finding.create]
requires_approval: [pull_request.merge]
prohibited_actions: [secret.export, production.deploy]
evidence_requirements: [source_revision, tool_receipt]
failure_policy: inconclusive_blocks_execution
```

The prose artifact remains for model context. The manifest becomes enforceable policy. Neither silently substitutes for the other.

### 5. Provider and tool adapters

Adapters must be capability-specific, not vendor-specific theatre. A Higgsfield-style creative adapter would request `creative.generate`, enforce account/project/budget constraints, capture provider request IDs and asset hashes, and return a receipt. It must never expose provider credentials to an agent.

The first adapter targets should be selected by evidence of demand and risk, not logo value:

1. GitHub: repository read/write, pull-request and release authorization.
2. A creative-generation provider: cost, brand safety, asset provenance, publishing approval.
3. Payments/fintech: read-only first; payment execution always human-approved.
4. Cloud deployment: environment and change-control enforcement.

## Architecture boundaries

| Component | Owns | Must not own |
| --- | --- | --- |
| Identity provider / delegated-auth bridge | User login and consent | Tool authorization policy or provider secrets |
| SkillOS Labs Inc Agent Passport | Delegation scope and expiry | User passwords or long-lived third-party credentials |
| Policy decision point | Typed authorization decision | Model reasoning or autonomous side effects |
| Provider adapter | Credential custody and execution translation | Blanket authority beyond its grant |
| Evidence ledger | Tamper-evident receipts and retention policy | A false claim that the output is correct |
| Agent client | Planning, model choice, UI | Unreviewed escalation of its own authority |

## What exists today

The repository has early foundations, not the finished plane:

- MCP JSON-RPC gateway, discovery, activation, routing, OAuth endpoints, API keys, scopes, entitlements, and workflow approval paths;
- a registry of 50 governed skill artifacts, now loaded as canonical artifacts for activation;
- DCS three-state validation, Ed25519 document verification, no-floating-model checks, external-skill admission evidence, SSRF guard, and decision/audit models;
- deployment and model-provider configurations that correctly return unavailable/inconclusive states in tested paths.

It does **not** yet have a portable signed passport format, cross-agent delegated consent, policy decision API, append-only receipt verification, live provider evidence at scale, or enough post-deploy evidence to claim universal-agent readiness.

## 12-month execution sequence

### Phase A — Make current MCP trustworthy (0–6 weeks)

1. Keep the capability-assurance evidence gates mandatory for platform changes.
2. Build a deployed acceptance suite: authenticated activation of all 53 canonical skills, negative-scope tests, connector unavailable semantics, and health-to-activation path checks.
3. Replace in-memory evaluation storage with durable, immutable evaluation run storage before presenting historical results to users.
4. Require each publicly listed MCP tool to declare: auth requirement, side-effect class, provider dependencies, state model, and tests.
5. Create a live release evidence record after every production deployment.

Exit criterion: no public “MCP ready” claim without a current release receipt and all tested tools reporting `VERIFIED`, `PARTIAL`, or `UNAVAILABLE` honestly.

### Phase B — Agent Passport alpha (6–14 weeks)

1. Define a versioned signed-token specification and threat model.
2. Implement issue, verify, revoke, constrain, and delegate flows with short expiry and explicit audience binding.
3. Add a policy decision endpoint with `ALLOW`, `DENY`, `REQUIRE_APPROVAL`, and `INCONCLUSIVE`; no generic boolean authorization.
4. Ship TypeScript and Python verification SDKs plus an MCP middleware package.
5. Run a red-team suite for delegation escalation, confused deputy, replay, tenant escape, clock skew, and stale revocation.

Exit criterion: one controlled GitHub read/write workflow and one creative-generation workflow use the same Passport semantics end to end.

### Phase C — Evidence Gateway beta (3–6 months)

1. Produce signed receipts for decisions and executions, with privacy-minimized hashes and tenant-scoped retention.
2. Add a verifiable receipt export and enterprise audit viewer.
3. Convert 5–10 highest-value skills to dual prose + manifest artifacts.
4. Add policy bundles for code changes, creative generation, research, and deployment.
5. Publish an open interoperability specification and reference MCP server.

Exit criterion: an external agent can request a capability, receive a constrained grant, execute through an adapter, and provide a verifiable receipt to another system.

### Phase D — Ecosystem adoption (6–12 months)

1. Integrate delegated authentication through standards-based OIDC; consider a Versine integration only after reviewing its security and commercial terms.
2. Publish adapters for coding, creative, cloud, and regulated-workflow ecosystems.
3. Establish a public conformance suite; “SkillOS Labs Inc Compatible” requires passing it, not filling out a form.
4. Launch a policy/manifest registry with publisher provenance, review state, revocation, and transparent evidence.
5. Recruit design partners with one measurable risk: unauthorized publish, overspend, data disclosure, or untraceable agent action.

Exit criterion: three independent client types use the same grants and receipts without a custom, provider-specific policy model.

## Metrics that matter

Do not optimize “number of skills” or “number of MCP tools” as primary success metrics. Track:

- percentage of consequential calls with a valid Passport and receipt;
- policy decision latency p50/p95 and local-verification availability;
- denied/approval-required actions correctly blocked, sampled against human review;
- receipt verification success rate and missing-evidence rate;
- time to investigate an agent incident from receipt alone;
- provider-adapter coverage and independently verified active integrations;
- false-positive rate: claims marked `VERIFIED` that fail post-deploy acceptance.

## Pre-mortem

| Likely failure | Early signal | Mitigation |
| --- | --- | --- |
| SkillOS Labs Inc becomes an expensive policy wrapper agents bypass | SDK is not on the critical path; integrations only demo it | Make grants necessary for sensitive adapter execution and keep local verification fast. |
| The product overclaims universal compatibility | Long tool list, few independent end-to-end tests | Publish a conformance matrix with `VERIFIED/PARTIAL/UNAVAILABLE` states. |
| Passport becomes a confused-deputy escalation vector | Delegation chains widen scopes or survive revocation | Audience-bound, short-lived grants; monotonic scope reduction; replay protection; red-team tests. |
| Evidence ledger leaks sensitive prompts or assets | Receipts collect full provider payloads | Hash/minimize content, encrypt tenant data, define retention, support deletion workflows. |
| Human approval destroys user experience | Approval queues become default for routine actions | Use risk tiering; pre-authorize narrow, expiring budgets and action classes. |
| Vendor integration consumes the roadmap | A new provider requires custom policy semantics | Keep a small adapter contract; reject integrations that cannot supply verifiable request/result identifiers. |

## Tensions

1. **Open interoperability versus moat.** Open Passport and receipt formats improve adoption but reduce proprietary lock-in. Choose openness because trust infrastructure is only credible when third parties can verify it; the moat becomes operating the best policy/evidence service and conformance network.
2. **Low-friction autonomy versus human control.** Approval gates reduce speed. Use narrowly scoped, expiring delegated grants for routine actions and reserve approval for irreversible, high-cost, or regulated operations.
3. **Rich evidence versus privacy.** Detailed receipts help investigations but increase sensitive-data exposure. Store hashes and minimal metadata by default; make detailed artifacts explicit, scoped, and retained only as necessary.
