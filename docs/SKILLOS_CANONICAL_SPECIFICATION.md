# SkillOS Canonical Project Specification & Source of Truth

**Document Version:** 1.0.0  
**Status:** Authoritative / Canonical Source of Truth  
**Last Synchronized:** October 2026  
**Scope:** Entire SkillOS Project (Platform, Runtime, Registry, CLI, MCP Gateway, APIs, Documentation, UX)

---

## 1. Product Identity & Purpose

- **Name:** SkillOS (SkillOS Labs Inc)
- **Tagline:** The Governance Plane for Autonomous AI & Domain Specialists
- **Core Value Proposition:** Equips any AI assistant (ChatGPT, Claude, Cursor, local LLMs) with 53 canonical domain specialist blueprints (SDS 1.0) and high-assurance governance tools.
- **Provider-Neutral Philosophy:** SkillOS is AI-agnostic. The user experience is built around user goals ("What can I accomplish?"), not the underlying LLM provider.
- **User Personas:**
  - *Non-Technical Professionals:* Knowledge workers using AI tools (ChatGPT, Claude) for work who want defensible domain blueprints without technical setup.
  - *Engineers & Technical Leads:* Developers integrating MCP tools, automated evaluation pipelines, and autonomous agent orchestration.
  - *Enterprise Governance & Security Teams:* Compliance officers requiring cryptographic attestation, decision accountability ledgers, and deterministic rule sandboxing.

---

## 2. Platform Architecture

- **Web Platform:** Next.js 14 App Router, TypeScript, React 18 / Next.js Server Components.
- **Runtime Environment:** Node.js 20+ LTS (with web worker isolates and asynchronous attestation streams).
- **Database Infrastructure:** **Neon Serverless PostgreSQL** via Prisma ORM.
  - *Strict Rule:* SkillOS's internal database is exclusively Neon PostgreSQL. (Supabase is an external tool connector for user-connected databases, never SkillOS platform database).
  - *Connection Strings:* `DATABASE_URL` (pooled for application queries) and `DIRECT_URL` (direct for migrations).
- **Background & Durable Execution:** Inngest serverless event queue for web crawls and asynchronous multi-step jobs.
- **Hosting & Edge Infrastructure:** Vercel serverless / edge runtime with strict zero-leak secret handling.

---

## 3. Skill Registry & Specification Standard (SDS 1.0)

- **Total Canonical Skills:** Exactly **53 skills** verified across 5 tiers (Tier 0 to Tier 4).
  - *Tier 0 (Foundational - 6 skills):* `alignment-guardian`, `codebase-audit-before-build`, `hallucination-guard`, `security-principles`, `software-architect`, `systems-thinking`.
  - *Tier 1 (Domain Specialists - 27 skills):* `agentic-workflow-specialist`, `agriculture-specialist`, `backend-specialist`, `cybersecurity-specialist`, `data-science-specialist`, `database-specialist`, `devops-specialist`, `education-specialist`, `energy-specialist`, `finance-specialist`, `financial-due-diligence`, `fintech-specialist`, `frontend-specialist`, `government-specialist`, `healthcare-specialist`, `hospitality-specialist`, `industry-analyst`, `industry-knowledge-anchor`, `legal-specialist`, `logistics-specialist`, `manufacturing-specialist`, `media-specialist`, `ml-ai-specialist`, `mobile-specialist`, `real-estate-specialist`, `retail-specialist`, `tourism-specialist`.
  - *Tier 2 (Ecosystem & Framework Specialists - 8 skills):* `docker-specialist`, `industry-intelligence`, `nextjs-expert`, `nodejs-expert`, `postgresql-specialist`, `python-specialist`, `react-expert`, `typescript-specialist`.
  - *Tier 3 (Design & Quality Patterns - 10 skills):* `accessible-interaction-patterns`, `auth-patterns`, `cicd-patterns`, `design-token-architecture`, `fact-checker`, `motion-and-reduced-motion`, `prompt-quality-evaluator`, `responsive-composition-patterns`, `testing-patterns`, `visual-system-governance`.
  - *Tier 4 (Meta & Judgment Engines - 2 skills):* `agentic-orchestrator`, `judgment-engine`.
- **Registry Synchronization:** Dual-location parity between root `registry/` and `runtime/registry/` (0 diffs against golden baseline).
- **SDS Version:** **SDS 1.0** (Skill Definition Standard 1.0). Requires 13 mandatory structural sections, typed input/output contracts, and failure recovery modes.

---

## 4. MCP Gateway (Model Context Protocol)

- **Endpoint:** `POST https://founderskillos.xyz/api/mcp`
- **Total Registered Tools:** Exactly **45 tools** with 100% active handler coverage.
- **Tool Categories (8 Domains):**
  1. *Skill Tools (6):* `list_skills`, `activate_skill`, `get_skill_info`, `chain_skills`, `create_workflow`, `get_skill_routing`.
  2. *Tool Connectors (3):* `list_connectors`, `test_connector`, `connector_status`.
  3. *Autonomous Agents (8):* `create_agent`, `list_agents`, `execute_agent`, `get_agent_status`, `pause_agent`, `resume_agent`, `terminate_agent`, `get_agent_logs`.
  4. *Workflow Engine (4):* `workflow_list`, `workflow_trigger`, `workflow_pause`, `create_workflow` (also in skills).
  5. *Knowledge & Research (8):* `knowledge_query`, `knowledge_add`, `knowledge_share`, `research_query`, `knowledge_crawl`, `research_share`, `memory_search`, `knowledge_search`.
  6. *Identity & Governance (3):* `org_members`, `audit_log`, `user_context`.
  7. *Decision Accountability & Provenance (6):* `decision_log`, `boardroom_submit`, `decision_outcome`, `alignment_calibration`, `provenance_verify`, `decision_history`.
  8. *Registry & Quality Evaluation (8):* `marketplace_search`, `skill_publish`, `skill_validate`, `skill_contribute`, `skill_evaluate`, `skill_version_history`, `deployment_validate`, `system_health`.

---

## 5. AI Providers & Resilience Architecture

- **Provider Abstraction:** `ModelAdapter` interface implemented across Google Gemini, Anthropic, OpenAI, Mistral, and OpenRouter.
- **Failover & Resilience:** `ResilientFallbackAdapter` automatically detects transient upstream 503 capacity limits or 429 rate limit spikes, performing exponential backoff and transparent failover.
- **Inference Portability & Execution Autonomy (Four Execution Modes):**
  1. *Mode 1 — Deterministic Execution:* Pure static schema, manifest, and contract validation. Zero LLM, zero network, 100% reproducible trust baseline.
  2. *Mode 2 — Local WebGPU Execution:* In-browser quantized execution (e.g. Gemma 2B via `web-llm-engine.ts`) for lightweight classification, offline assistance, and zero-egress processing of sensitive documents.
  3. *Mode 3 — Hosted Execution:* Resilient frontier model cloud inference across Gemini, Claude, and GPT with automatic capacity failover.
  4. *Mode 4 — Enterprise Private Execution:* Direct routing to customer-controlled VPC endpoints where data never leaves the client's corporate perimeter.
- **Dynamic Inference Router:** Evaluates task requirements, device WebGPU hardware capabilities, document sensitivity, and enterprise egress policies to select the optimal execution mode.
- **SkillOS Guide Assistant:**
  - Backed by Google Gemini on the server side via `SKILLOSUSERGUIDE_API_KEY`.
  - Candidate model failover: `gemini-flash-latest` and `gemini-3.8-flash`.
  - Epistemic Status enforcement: Always marks output as `verified_knowledge`, `found_in_registry`, `attempted_action`, `unverified`, or `needs_human_support`.
  - Offline mode: If no key is configured or all providers fail, degrades to structured offline guides linking to `/start` and 53 local registry skills.
  - Secret containment: Automated regex and literal scrubbing prevents any credential exposure.

---

## 6. Official Human Support Channels

1. **WhatsApp:** `+254180952161` (Instant direct chat)
2. **Email:** `support@founderskillos.xyz` (Verified company support inbox)
3. **Instagram:** `@skilloslabsinc` (`https://instagram.com/skilloslabsinc`)
4. **Reddit:** `u/skillOsv` (`https://reddit.com/user/skillOsv/`)

---

## 7. User Experience & Non-Technical Principles

- **Zero-Setup Quick Start (`/start`):** Goal-based selection (Write, Research, Analyze, Organize, Plan, Review) allowing non-technical users to copy ready-to-run prompts with 1 click.
- **Marketplace (`/marketplace`):** Search and filter all 53 domain specialists with 1-click clipboard blueprint generation.
- **Answer Studio (`/answers`):** Grounded multi-model research with evidence hashes.
- **Changelog (`/changelog`):**
  - Displays the latest 5 updates by default.
  - Strips raw git commit hashes from public display.
  - Provides "View all version history" to inspect complete multi-release archives without clutter.
- **"I'm Stuck" Recovery:** Standardized 4-step recovery pattern and instant support escalation card.

---

## 8. Permanent Engineering Invariant

> **Current Specification = Current Implementation = Current Interfaces = Current Documentation = Current UI = Current Tests = Current Configuration = Current Metadata = Current Production Behavior.**
