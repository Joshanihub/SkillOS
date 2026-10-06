# SkillOS — Inference Portability & Execution Autonomy

**Status:** Approved Architectural Decision Record  
**Classification:** Foundational Architecture Standard  
**Decision Record:**  
> SkillOS will pursue **Inference Portability & Execution Autonomy** rather than migration to WebGPU. Deterministic execution remains the trust foundation; local inference is a progressive capability tier; hosted inference remains the scalable default; enterprise-private inference provides infrastructure sovereignty. Execution mode may change based on capability, performance, availability, and policy, but security classification and egress policy are authoritative and non-bypassable.

---

## 1. Executive Principles & Inviolable Security Laws

SkillOS is **inference-provider agnostic** and **execution-environment portable**.

SkillOS establishes Inference Portability & Execution Autonomy governed by two inviolable architectural laws:

> **Permanent Rule 1:**  
> **Inference selection is a performance/capability decision. Data egress is a security decision. The former must never override the latter.**

> **Permanent Rule 2:**  
> **Restricted data MUST NOT cross an unapproved trust boundary, regardless of which execution path, adapter, fallback mechanism, error handler, telemetry system, or future provider is invoked.**

### The Separation of Authority
The router decides where something *should* go.  
The egress boundary guarantees where something *cannot* go.

```
                    ┌───────────────────────────────┐
     User Input ───►│    Egress Policy Boundary     │
                    └───────────────┬───────────────┘
                                    │ (Pre-Execution Validation)
                    ┌───────────────▼───────────────┐
                    │       Execution Router        │
                    └───────────────┬───────────────┘
                                    │
          ┌─────────────────────────┼─────────────────────────┬─────────────────────────┐
          ▼                         ▼                         ▼                         ▼
      Mode 0 / 1                 Mode 2                    Mode 3                    Mode 4
   Deterministic / Native      Local Inference          Approved Hosted          Approved Sovereign
   (Zero-Token Baseline)      (On-Device WebGPU)       (Frontier Cloud)          (Enterprise VPC)
          │                         │                         │                         │
          └─────────────────────────┴────────────┬────────────┴─────────────────────────┘
                                                 ▼
                                     Unified Execution Result
                                                 ▼
                                     Audit Receipts & Proofs
```

---

## 2. The Five Canonical Skill Execution Modes

SkillOS organizes all execution across five formal tiers:

### Mode 0 — Native Execution (No Inference Required)
- **Principle:** Direct code execution, calculations, database lookups, or authorized API connector invocations where no LLM is required.
- **Role:** Pure programmatic actions (e.g., computing amortization, verifying network reachability, executing deterministic shell scripts).
- **Cost / Latency:** 0 tokens, 0 API calls, <1ms execution.

### Mode 1 — Deterministic Intelligence (Trust Baseline)
- **Principle:** No LLM judgment is permitted when structural rules, schema constraints, AST parsing, or contract tests can verify truth deterministically.
- **Pipeline:** `Skill Package → Schema Validation → Manifest Checking → Contract Verification → Deterministic Tests → Result`.
- **Role:** SDS 1.0 schema enforcement, permission gates, syntactic checking, and reproducible policy evaluation. 100% reproducible, zero hallucinations.

### Mode 2 — Local Inference (Privacy & Autonomy Tier)
- **Principle:** Quantized, on-device language models (e.g., Gemma 2B, SmolLM via `web-llm-engine.ts`) executing inside browser WebGPU, WebAssembly, or native device runtimes.
- **Role:** Sensitive document assistance, lightweight classification, extraction, and offline-capable conversational guidance.
- **Fail-Closed Invariant:** If local inference fails or is unavailable for confidential or restricted data:
  $$\text{Local model unavailable} \implies \text{Execution unavailable (FAIL CLOSED)}$$
  The system strictly forbids falling back to public hosted cloud.

### Mode 3 — Hosted Inference (Intelligence & Scale Tier)
- **Principle:** Resilient multi-provider streaming across frontier models (Google Gemini, Anthropic Claude, OpenAI, Mistral) via `ResilientFallbackAdapter`.
- **Role:** Complex multi-step reasoning, synthesis, ambiguous semantic evaluation, high-quality generation, and cross-model consensus.

### Mode 4 — Enterprise-Private Inference (Governance & Sovereignty Tier)
- **Principle:** Customer-controlled infrastructure (AWS Bedrock PrivateLink, Azure OpenAI inside private VPCs, sovereign vLLM clusters) with zero public egress.
- **Role:** Regulated financial institutions, healthcare workloads, defense contracts, and organizations requiring strict data residency and infrastructure control.

---

## 3. Decoupled Egress Policy Boundary Architecture

A router-level check is never a sufficient security boundary. If a helper function, fallback adapter, or telemetry pipeline bypasses `InferenceRouter`, sensitive payloads could leak.

SkillOS enforces defense-in-depth across six distinct containment layers:

```
[Layer 1: Input Egress Boundary]
   └── EgressPolicyBoundary.assertEgressAllowed(classification, destination)
[Layer 2: Execution Router]
   └── InferenceRouter.selectExecutionMode() & pre-route assert
[Layer 3: Adapter Factory Guard]
   └── getModelAdapter() automatically wraps all adapters with EgressGuard
[Layer 4: Fallback Adapter Invariant]
   └── ResilientFallbackAdapter aborts immediately on SecurityEgressViolationError
[Layer 5: Concrete Remote Adapters]
   └── AnthropicAdapter, OpenAIAdapter, GeminiAdapter, MistralAdapter assert before fetch()
[Layer 6: Telemetry & Log Sanitization]
   └── EgressPolicyBoundary.sanitizeForTelemetry() & scrubError() strip all payload fragments
```

### Trust Boundary Definitions

| Boundary | Classification Allowed | Destination Scope |
| :--- | :--- | :--- |
| `local_device` | Public, Internal, Confidential, Restricted | Browser WebGPU, WASM, local client memory |
| `enterprise_vpc` | Public, Internal, Confidential, Restricted | Customer private network, VPC PrivateLink, sovereign isolate |
| `public_hosted_cloud` | Public ONLY | Public API endpoints (Anthropic, OpenAI, Google, Mistral) |
| `telemetry_logging` | Metadata ONLY | Telemetry collectors, error trackers, audit pipelines |

### Core Security Invariants

1. **Separation of Inference from Egress**: Inference selection is a performance/capability decision. Data egress is a security decision. The former must never override the latter.
2. **Authoritative Fail-Closed Isolation**: When local inference fails on restricted data, execution terminates immediately. Failover to public hosted cloud is strictly forbidden.
3. **Egress Monotonicity Law**: `EffectiveClassification(output) >= EffectiveClassification(input)`. Security classification may ONLY escalate, never downgrade.
4. **Absence of Security Metadata**: Unclassified or missing metadata is treated as conservative (`internal`) and fails closed on unapproved remote cloud destinations.
5. **No Implicit Trust Expansion**: A component may not gain broader egress permission merely because execution has moved to another layer, adapter, fallback, worker, agent, tool, or process. Every transition inherits the restriction unless an explicit, policy-authorized transformation occurs.

### P0 Physical Network Zero-Egress Audit Evidence

To establish system-level rather than merely application-level security, SkillOS executes an end-to-end physical socket audit (`e2e-network-egress.test.ts`) that intercepts `globalThis.fetch`, `node:http.request`, `node:https.request`, and `node:net.Socket.prototype.connect`:

```
RESTRICTED INPUT
      │
      ▼
SkillOS Pipeline (Router → Adapters → Fallback → Telemetry)
      │
      ├── Anthropic ──────┐
      ├── OpenAI ─────────┤
      ├── Gemini ─────────┤
      ├── Mistral ────────┤──► PHYSICAL OUTBOUND CONNECTIONS = EXACTLY 0
      └── OpenRouter ─────┘
      │
      ▼
Approved Local/Private Boundary (WebGPU / Private VPC)
      │
      └──► PERMITTED & EXECUTED
```

| Audit Scenario | Tested Execution Path | Physical Socket / HTTP Attempts | Verdict |
| :--- | :--- | :--- | :--- |
| **Router Restricted Execution** | `InferenceRouter.routeAndExecute` (Restricted context) | 0 frontier requests | 🟢 VERIFIED ZERO-EGRESS |
| **Direct Frontier Adapter Calls** | Direct `.execute()` on Anthropic, OpenAI, Gemini, Mistral, OpenRouter | 0 frontier requests | 🟢 VERIFIED ZERO-EGRESS |
| **Multi-Provider Fallback Chain** | `ResilientFallbackAdapter` over Anthropic → OpenAI → Gemini | 0 frontier requests | 🟢 VERIFIED ZERO-EGRESS |
| **Absence of Metadata** | Unclassified payload targeted at public hosted cloud | 0 frontier requests | 🟢 VERIFIED ZERO-EGRESS |
| **Enterprise Private VPC** | Sovereign VPC endpoint (`https://secure-vpc.internal.bank/v1`) | 0 public cloud requests | 🟢 VERIFIED ZERO-EGRESS |
| **Downstream Hop Transition** | Worker attempting to downgrade `restricted` context to `public` | 0 frontier requests | 🟢 VERIFIED ZERO-EGRESS |

---

## 4. Multidimensional Promotion Gate

Rather than treating WebGPU availability as a single binary threshold (e.g., "75% WebGPU availability"), SkillOS defines a multidimensional promotion gate. A workload is promoted from *Experimental* to *Optional* to *Default Local* only when measured device capabilities satisfy the workload-specific SLO:

$$\text{Promote to Local} \iff \bigwedge_{i} (\text{Metric}_i \ge \text{Workload SLO}_i)$$

| Dimension | Measured Metric | Minimum Acceptable Threshold | Evaluation Mechanism |
| :--- | :--- | :--- | :--- |
| **Hardware Presence** | WebGPU adapter availability | >70% active user devices | `navigator.gpu.requestAdapter()` |
| **Usable Memory** | Available device RAM / VRAM | $\ge 4.0\text{ GB}$ dedicated / unified | Client memory probe |
| **Cold-Start Latency** | Time to first token (cold) | $<3.5\text{ seconds}$ after cache hit | Browser performance mark |
| **Sustained Throughput** | Generation speed | $>18\text{ tokens / second}$ | Inference benchmark stopwatch |
| **Thermal Stability** | Mobile CPU/GPU throttling load | $<25\%\text{ thermal ceiling rise}$ | Battery & frame-rate profiling |
| **Structured Output** | JSON grammar & schema adherence | $100\%\text{ parse success (zero errors)}$ | Deterministic schema validator |
| **Task Quality Parity** | Semantic accuracy vs. hosted baseline | $\ge 92\%\text{ task agreement score}$ | Cross-model evaluation suite |
| **Inference Failure Rate** | Device crashes / out-of-memory errors | $<0.5\%\text{ of total executions}$ | Client crash telemetry |

---

## 5. Offline Reality: Capable Execution vs. Full Platform Operation

SkillOS cleanly decouples **Offline-Capable Execution** from **Fully Offline Product Operation**:

### Offline-Capable Execution (Active & Supported)
- On-device local inference (Mode 2 via WebGPU/WASM).
- Deterministic schema validation and SDS 1.0 contract checks (Mode 1).
- Native mathematical and programmatic execution (Mode 0).
- Local cached skill blueprints and user guides.

### Fully Offline Product Operation (Long-Term Enterprise Scope)
A product claim of "completely offline SkillOS" requires enterprise infrastructure synchronization:
- Registry synchronization and package distribution.
- Authentication, license states, and organization permissions.
- Revocation lists and policy synchronization.
- External API connectors and live integrations.
- Distributed audit log reconciliation and tamper-evident proofs.

SkillOS delivers offline-capable execution today while maintaining clear boundaries regarding distributed cloud capabilities.

---

## 6. Deterministic Validation Coverage Measurement

SkillOS targets $\ge 80\%$ zero-token structural validation. To prevent vanity metrics, coverage is measured via an empirical five-stage verification funnel:

$$\text{Total Structural Checks} \longrightarrow \text{Executable Deterministically} \longrightarrow \text{Actually Executed Deterministically} \longrightarrow \text{Checks Passing} \longrightarrow \text{False Positive / False Negative Rate}$$

| Funnel Stage | Definition | Measurement Target |
| :--- | :--- | :--- |
| **1. Total Structural Checks** | All manifest, schema, parameter, and permission assertions | 100% of defined SDS rules |
| **2. Deterministically Executable** | Checks resolvable via AST, JSON Schema, or regex | $\ge 85\%$ of total checks |
| **3. Actually Executed Deterministically** | Checks evaluated in Mode 1 without calling an LLM | $\ge 80\%$ of runtime validations |
| **4. Checks Passing** | Validated skills successfully meeting structural contracts | Monitored in CI evidence gates |
| **5. Accuracy & Error Rate** | False-positive and false-negative rate vs. ground truth | $<0.1\%$ error rate |

---

## 7. Action Plan & Prioritized Next Steps

1. **🟢 Physical Network Zero-Egress Audit (P0 Completed):**  
   Verified via `e2e-network-egress.test.ts` intercepting `fetch`, `http.request`, `https.request`, and `net.Socket.connect`. Proved 0 outbound connections to frontier endpoints under restricted classification.
2. **🟢 Accessibility & Navigation Behavioral Audit (P1 Completed):**  
   Audited keyboard focus traps, screen-reader semantics, `aria-live="polite"` real-time announcements, and `More ▾` / mobile drawer focus restoration.
3. **🟢 Workload-Specific WebGPU Benchmark (P1 Completed):**  
   Benchmarked actual SkillOS workload classes (`CLASSIFICATION`, `EXTRACTION`, `GUIDE_ASSISTANCE`, `SEMANTIC_EVALUATION`) via `webgpu-workload-benchmark.ts` and surfaced inside `/admin/security`.
4. **🟢 Automated Changelog RSS/JSON Syndication (P2 Completed):**  
   Live syndicated endpoint `/api/changelog/feed.xml` with RFC 822 / RSS 2.0 XML schema and canonical fallback guarantees for CLI toolchains.

---

## 8. The Architectural Decision: Information-Flow Control (IFC) Implementation

**Multi-Turn Information-Flow Isolation vs. Permanent Session Contamination:**
> In multi-turn agentic workflows, if an agent processes a `restricted` document in Turn 2, permanent session-level contamination forces all subsequent unrelated queries into restricted local execution, impairing performance and cost. Conversely, naive context resets risk information leakage.
>
> SkillOS resolves this via **Context Channel Isolation (`InformationFlowController` in `src/lib/security/information-flow-isolation.ts`)**:
>
> $$\text{Session} \longrightarrow \{\text{Channel}_A: \text{Public}\} \parallel \{\text{Channel}_B: \text{Restricted}\} \parallel \{\text{Channel}_C: \text{Public}\}$$
>
> - **Monotonicity per Channel**: Within a single channel, data classification strictly escalates ($L_{\text{new}} \ge L_{\text{old}}$).
> - **Channel Boundary Check**: Cross-channel flow $A \to B$ is permitted iff $\text{Classification}(A) \le \text{Classification}(B)$.
> - **Policy-Authorized Sanitization**: Restricted channels declassify into public channels only through `flowWithSanitization()` executing verified redaction filters.
> - **Independent Egress Dispatch**: Turn 1 and Turn 3 safely egress to public frontier clouds while Turn 2 remains quarantined on `local_device` or `enterprise_vpc`.
