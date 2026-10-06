# SkillOS — Inference Portability & Execution Autonomy

**Status:** Approved Architectural Specification  
**Classification:** Foundational Architecture Standard  
**Governing Principle:** *Write a skill once. Execute it wherever the required capabilities, latency requirements, and privacy boundaries dictate.*

---

## 1. Executive Vision

SkillOS is **inference-provider agnostic** and **execution-environment portable**.

SkillOS does not equate its future to a binary migration from hosted APIs to client-side WebGPU. Instead, SkillOS establishes **Inference Portability & Execution Autonomy** as a foundational capability tier:

```
                           User Request
                                │
                         SkillOS Runtime
                                │
                        Inference Router
                                │
        ┌───────────────────────┼───────────────────────┬───────────────────────┐
        ▼                       ▼                       ▼                       ▼
  Mode 1: Deterministic   Mode 2: Local       Mode 3: Hosted        Mode 4: Enterprise
  (Rules / Schemas / AST) (WebGPU / WebLLM)   (Gemini/Claude/GPT)   (Private VPC / BYOK)
        │                       │                       │                       │
        └───────────────────────┴───────────┬───────────┴───────────────────────┘
                                            ▼
                                  Unified Execution Result
                                            ▼
                                  Evidence & Audit Receipts
```

---

## 2. The Four Skill Execution Modes

### Mode 1 — Deterministic Execution (Zero-LLM Foundation)
- **Principle:** No LLM is required when structural rules, schema constraints, or static analysis can provide deterministic verification.
- **Pipeline:** `Skill Package → Schema Validation → Manifest Checking → Contract Verification → Deterministic Tests → Result`.
- **Characteristics:**
  - 100% reproducible and tamper-proof.
  - Zero financial cost, zero network latency.
  - Complete immunity to model hallucinations, drift, or rate limits.
- **Role in SkillOS:** The primary foundation of trust. An LLM is never allowed to guess whether a skill exists or whether its schema is valid; deterministic code proves it first.

### Mode 2 — Local Execution (Browser WebGPU & WebAssembly)
- **Principle:** Client-side quantized language models (e.g., Gemma 2B, SmolLM) running directly in the user's browser or device without third-party network transmission.
- **Ideal Use Cases:**
  - Lightweight conversational guidance and "I'm Stuck" recovery assistance.
  - Document classification, entity extraction, and local markdown formatting.
  - Zero-network operation for privacy-sensitive enterprise files.
- **Hardware Realities:** WebGPU hardware capabilities, unified memory limits, and mobile thermal throttling are variable. Mode 2 is a tiered capability, never an unconditional assumption.

### Mode 3 — Hosted Execution (Multi-Model Resilient Cloud)
- **Principle:** Centralized inference streaming across frontier models (Google Gemini, Anthropic Claude, OpenAI, Mistral) via SkillOS's `ResilientFallbackAdapter`.
- **Ideal Use Cases:**
  - Deep cross-domain synthesis and multi-step agentic planning.
  - Frontier evaluation grading and complex multi-page document reasoning.
  - Consistent latency and high throughput across heterogeneous client devices.

### Mode 4 — Enterprise Private Execution (VPC / On-Premises)
- **Principle:** Execution routed to customer-controlled inference endpoints (e.g., AWS Bedrock PrivateLink, Azure OpenAI inside enterprise VPCs, or self-hosted vLLM clusters).
- **Ideal Use Cases:**
  - Regulated financial institutions, healthcare providers, and defense contractors.
  - Organizations with strict legal mandates: *"Documents must never leave our sovereign infrastructure."*
  - SkillOS acts as the governance plane and skills standard, without owning or seeing the raw document payloads.

---

## 3. Portable Execution Environments

| Environment | Supported Runtimes | Primary Strengths | Constraint Considerations |
| :--- | :--- | :--- | :--- |
| **Browser** | WebGPU, WebAssembly, LocalStorage | Zero install, instant user start, local privacy | Memory limits, mobile battery/thermals |
| **Desktop** | Node.js, Native Rust/C++ runners, Local GPUs | High memory, local files, native speed | Requires desktop application or CLI |
| **Mobile** | Native Platform ML (CoreML, NNAPI) | Ubiquitous access, personal workflows | Strict background execution limits |
| **Server** | Cloud GPUs, Serverless Isolates (V8 / MicroVMs) | Predictable performance, scale-to-zero | Incurs ongoing cloud compute costs |
| **Enterprise** | Private VPC, Kubernetes sidecars | Sovereign data isolation, zero external egress | Custom network routing & VPN setup |

---

## 4. The Inference Router Decision Matrix

When a user or agent invokes a skill, the **Inference Router** evaluates runtime factors in real-time:

```
                                  Evaluate Task
                                        │
                         Is task purely structural/schema?
                                  ├── YES ──► Mode 1: Deterministic Execution
                                  └── NO
                                        │
                      Does enterprise policy forbid egress?
                                  ├── YES ──► Mode 4: Enterprise Private
                                  └── NO
                                        │
                    Is document confidential OR user offline?
                                  ├── YES
                                  │     └── Device supports WebGPU?
                                  │           ├── YES ──► Mode 2: Local WebGPU
                                  │           └── NO  ──► Mode 1 (Deterministic Fallback)
                                  └── NO
                                        │
                          Requires frontier model reasoning?
                                  ├── YES ──► Mode 3: Hosted Cloud Inference
                                  └── NO  ──► Dynamic cost/latency optimization
```

---

## 5. Architectural Correctness: Addressing Key Assumptions

### 1. WebGPU ≠ Guaranteed Local AI
WebGPU provides hardware compute shaders; it does not guarantee that a user's phone or 8GB laptop can load and run a 2B+ parameter model smoothly. Memory allocation failures, mobile thermal throttling, and large weight download times (1–2GB) mean client-side execution must be an opt-in or progressive enhancement, never a hard prerequisite for using SkillOS.

### 2. Offline Inference ≠ Offline SkillOS
Running inference locally does not make SkillOS entirely offline. Platform capabilities such as marketplace synchronization, organization permissions, live connector probes, and team handoffs require network connectivity. SkillOS cleanly decouples **offline inference** from **distributed platform state**.

### 3. Local Execution Does Not Automatically Guarantee Privacy
Keeping weights local is useless if client-side telemetry inadvertently sends prompt excerpts, stack traces, or document content to analytics servers. Privacy is an active architectural discipline:
- Client-side error trackers must sanitize all inputs.
- Telemetry captures only metadata (tokens, latency, status codes), never document bodies.
- Sanitized handoffs strictly redact all authentication tokens and file payloads.

---

## 6. Empirical Research & Measurement Protocol

Rather than committing prematurely to a specific provider or device paradigm, SkillOS establishes the following empirical test matrix for Mode 2 (Local Inference Adapter):

| Dimension | Metric | Success Baseline | Evaluation Target |
| :--- | :--- | :--- | :--- |
| **Device Reach** | WebGPU availability rate | >65% on modern desktop browsers | Automated telemetry probe |
| **Weight Footprint** | Model download size | <1.5 GB for Q4 quantized models | IndexedDB model cache |
| **Cold-Start Time** | Time to first token (cold) | <4.0 seconds after cache hit | In-browser stopwatch |
| **Throughput** | Generation speed | >15 tokens / second | Benchmarked on M-series / RTX / Intel Iris |
| **Thermal / Battery** | Mobile CPU/GPU load | <25% thermal ceiling during inference | Mobile profiling harness |
| **Output Quality** | SDS compliance evaluation | 100% adherence to 13-point schema | Deterministic validation test |
| **Structured JSON** | Grammar / schema adherence | Zero JSON parse errors on responses | Strict schema validation |
