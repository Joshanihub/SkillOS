# SkillOS AI Assistant — Comprehensive Architectural Audit & Production Blueprint

**Author:** Joshua Amani / SkillOS Labs Inc  
**Date:** October 6, 2026  
**Status:** Canonical Architectural Specification  

---

## 1. Current SkillOS Architecture
SkillOS Labs Inc is the open, model-agnostic operating system for AI skills. It operates across three primary layers:
- **Registry & Specification (Standard)**: 53 canonical skills across Tiers 0 to 4 defined under the Skill Definition Standard (SDS 1.0) in markdown format with 13 required components (identity, knowledge taxonomy, capability boundaries, decision engine, constraint matrix, failure mode library, quality gates, output templates, ethical constraints, safety layer, collaboration contract, validation records).
- **Runtime (Engine)**: Headless TypeScript runtime (`runtime/`) implementing the Model Context Protocol (MCP) server, stdio/SSE transports, dynamic worker thread sandboxes (`WarmSandboxPool`), distributed microVM isolate adapters, and Ed25519 cryptographic attestation streams (`AsyncAttestationBroker`).
- **Platform (Application & Gateway)**: Next.js 16.3.8 App Router platform (`platform/`) providing the web interface, Answer Studio (`/answers`), Registry Explorer (`/skills`), Marketplace (`/marketplace`), Studio (`/studio`), Connect IDE (`/connect-ide`), Dashboard (`/dashboard`), and the MCP HTTP Gateway (`/api/mcp`).

---

## 2. Existing AI Infrastructure
- **Model Adapters (`platform/src/lib/adapters/`)**: Unified `ModelAdapter` interface with adapters for Anthropic (Claude 3.5 Sonnet default), OpenAI (GPT-4o / GPT-5.4 default), Google Gemini (Gemini 3.8 Flash default), Mistral, and OpenRouter.
- **Resilient Fallback Adapter**: Automatically fails over on transient upstream 503 capacity errors or rate limit spikes without dropping user workflows.
- **AI Cost Tracker (`platform/src/lib/ai-cost-tracker.ts`)**: Tracks per-call token usage, calculates whole micro-USD costs, and maintains cost attribution records in PostgreSQL (`AiCallRecord`).
- **Hallucination Guard & Research (`platform/src/lib/hallucination-guard.ts`, `answer-service.ts`)**: Extractive claim validation and Tavily search provider integration for grounded, evidence-backed answers.

---

## 3. Existing MCP / Tool Architecture
- **Stateless JSON-RPC Gateway (`platform/src/app/api/mcp/route.ts`)**: Exposes 45+ MCP tools (e.g., `list_skills`, `activate_skill`, `get_skill_info`, `get_skill_routing`, `create_workflow`, `knowledge_query`, `research_query`, `system_health`, `deployment_validate`).
- **Database & Offline Resilience**: In production, reads from Neon PostgreSQL; in CI, testing, or offline environments without database connectivity, falls back to the 53 canonical skills from the local filesystem registry.
- **Security & Scoping**: Requests are authenticated via NextAuth session or API Bearer keys, with strict domain scoping, SSRF protection (`ssrf-guard.ts`), and parameter validation.

---

## 4. Existing Documentation & Knowledge Sources
- **Markdown Specification (`sds/spec/1.0/sds-1.0.json`, `sds/spec/1.0/sds-1.0.md`)**: Canonical schema defining all 13 required skill components.
- **Master Implementation Guide (`docs/MASTER_IMPLEMENTATION_GUIDE.md`)**: Defines system principles, non-mocking constitutional rules, and verified inventories.
- **User Documentation (`platform/src/app/docs/`)**: Guides for Quick Start, MCP installation, IDE configuration, SDS authoring, and connectors.
- **Skill Registry (`registry/` and `runtime/registry/`)**: 53 verified domain skill files containing real-world operational rules and failure modes.

---

## 5. Existing Authentication and Authorization
- **Auth.js (`next-auth` 5.0.0-beta.32)**: Session management via GitHub OAuth and credential cookies.
- **API Keys (`platform/src/app/api/keys/`)**: SHA-256 hashed API keys for external MCP clients (Cursor, Claude Desktop).
- **Role-Based Access Control (RBAC)**: Distinguishes between public anonymous users, authenticated users, subscribers (Free, Pro, Team, Enterprise), and verified administrators (`isAdmin: true`).
- **Skill Access Gating**: Distinguishes `ordinary`, `premium`, and `enterprise_only` access tiers, verified server-side before activating or viewing skill specifications.

---

## 6. Existing Database & Storage Architecture
- **Database Engine**: PostgreSQL on Neon Cloud with Prisma ORM 5.22.0.
- **Connection Modes**: Pooled connections (`DATABASE_URL`) with direct connection fallback (`DIRECT_URL`).
- **Key Tables**: `User`, `Account`, `Session`, `Skill`, `Connector`, `SupportTicket`, `SupportTicketResponse`, `AiCallRecord`, `AnswerRecord`, `DecisionRecord`.
- **Blob Storage**: AWS S3 presigned URLs for large artifacts and exports.

---

## 7. Existing Frontend Architecture
- **Framework**: Next.js 16.3.8 (React 19, App Router, Server Components default).
- **Design System**: Vanilla CSS Variables (`globals.css`), HSL palette, dark/light theme support with zero Tailwind runtime bloat.
- **Iconography**: `@phosphor-icons/react` exclusively (zero emoji chrome, zero raw unstyled SVGs).
- **Motion & Accessibility**: Fluid typography (`clamp`), GSAP micro-interactions, skip-to-content links, WCAG AA compliance.

---

## 8. Existing Production Deployment Architecture
- **Hosting**: Vercel Serverless (Next.js Platform), Node 22/24 runtime.
- **Background Jobs**: Inngest durable workers for asynchronous queue processing (crawler, TTL cleanups, health checks).
- **Domain**: `founderskillos.xyz` / `skillos.labs`.
- **Environment Management**: Environment variables managed via platform configuration (`platform/.env`, production dashboard).

---

## 9. Recommended Gemini Integration
- **Server-Side Credential**: `SKILLOSUSERGUIDE_API_KEY` configured strictly server-side.
- **Model**: `gemini-3.8-flash` (verified operational latency <1s).
- **Calling Mechanism**: Native Node.js `fetch` to Google Generative Language REST endpoint (`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent`).
- **Resilience**: 3-attempt exponential backoff retry on transient HTTP 503 or 429 capacity limits.
- **Secret Isolation**: Credential is never transmitted to the browser, never referenced in client code, and filtered out of all diagnostic outputs.

---

## 10. Recommended Assistant Architecture
```
User / Browser (UserGuideAssistant.tsx)
   │
   ▼ HTTP POST /api/user-guide (zod validation, rate limit)
Assistant Service Layer (user-guide-assistant.ts)
   ├── Safe Tools (assistant-tools.ts: find_skills, get_skill, check_status)
   ├── Grounding & Delimited Context Injection
   │
   ▼ Server-Side Provider Adapter (Gemini via SKILLOSUSERGUIDE_API_KEY)
Google Gemini REST API
   │
   ▼ Structured Response (Actions, Suggestions, Status, Receipts)
User / Browser (Rich Output Renderers, Feedback Widget, Support Escalation)
```

---

## 11. Tool Permission Model
- **Strict Least Privilege**: The assistant is an advisor and product guide, not an omnipotent execution agent.
- **Safe Read-Only Tools (Allowed without Confirmation)**:
  - `find_skills`: Query 53 canonical skills by goal, domain, or keyword.
  - `get_skill_overview`: Retrieve specialist identity, rules, and failure modes.
  - `check_system_status`: Inspect MCP gateway and runtime health.
  - `search_docs`: Query official documentation topics.
  - `get_support_channels`: Return verified contact channels.
- **High-Impact Actions (Blocked from Autonomous Execution)**:
  - Account changes, billing upgrades, API key creation, or destructive data actions are NEVER executed by the model.
  - The assistant emits an interactive **Confirmation Action Card** that links the user directly to the relevant platform page with clear instructions.

---

## 12. Knowledge & Context Strategy
- **Grounding Hierarchy**:
  1. Verified Live System State (`getAllSkills()`, system health).
  2. Canonical SDS 1.0 Specification (`sds/spec/1.0/sds-1.0.json`).
  3. Platform Documentation & Help Articles.
  4. Curated Support Contacts & Operational Procedures.
- **Context Hygiene**: The client sends only the current path and active skill ID (e.g., `path: "/skills/legal-specialist"`). No user tokens, credentials, or private drafts are forwarded to the model.

---

## 13. Failure & Recovery Strategy
- **Provider Outage (503 / 500)**: Bounded retries (3 attempts). If still failing, return clean offline fallback with 1-click manual blueprints and direct support options.
- **Quota / Rate Limits (429)**: Return clear notice that the assistant network is momentarily busy, accompanied by manual instructions.
- **Timeout Guard**: 30-second `AbortSignal` prevents hanging requests.
- **Tool Failures**: Explicitly reported as *"I attempted to retrieve this information, but the check could not be completed."* Never fabricate successful execution.
- **Malformed Outputs**: Validated against `zod` schemas server-side before reaching the client.

---

## 14. Security Model
- **Prompt Injection Defense**: All user queries, tool outputs, and retrieved documentation are wrapped in XML-style boundary tags (`<user_query>`, `<retrieved_data>`) with system instructions strictly forbidding override of platform rules.
- **Server-Side Authorization**: Tool execution authorization is checked in code on the server, never delegated to model discretion.
- **Secret Zero-Leak Guarantee**: Output sanitization filters scan responses to ensure no environment variables or key patterns are emitted.

---

## 15. Cost & Quota Strategy
- **Token Bounds**: System prompts capped at ~1,200 tokens; max output tokens capped at 1,024; conversation history limited to the last 6 messages.
- **Rate Limiting**: IP-based and session-based sliding-window rate limiting on `/api/user-guide` prevents abuse.
- **Static Knowledge Caching**: Common skill directories and support channels are cached in-memory server-side.

---

## 16. Feedback Architecture
- **User Feedback Loop**: Every response provides lightweight feedback buttons: *"Was this helpful? [Yes] [Not really]"*.
- **Diagnostic Reasons**: When negative, users can choose from 6 categorized reasons (Didn't answer question, Confusing instructions, Not useful, Something broken, Needed human help, Other).
- **Backend Ingestion**: Captured via `POST /api/user-guide/feedback` and logged to product telemetry for continuous UX improvement.

---

## 17. Human Support Architecture
- **Escalation Triggers**: User requests human help, repeated failures, billing/account queries, or clicking "I'm Stuck".
- **Configurable Channels**:
  - **Email**: `support@founderskillos.xyz` (or `SUPPORT_ADMIN_EMAIL`)
  - **WhatsApp**: `+254180952161`
  - **Instagram**: `@skilloslabsinc`
  - **Reddit**: `https://www.reddit.com/user/skillOsv/`
- **Support Handoff Bundle**: Pre-formats a sanitized report containing the issue summary, affected page, error code, and timestamp for 1-click submission.

---

## 18. Mobile UX Approach
- **Slide-out Sheet**: On mobile screens (<640px), the assistant opens as a clean bottom drawer with touch targets exceeding 48px.
- **Thumb-Friendly Controls**: Large buttons for copying prompts, switching to external AI apps (ChatGPT/Claude), and submitting feedback.
- **Zero Horizontal Scrolling**: Strictly bounded fluid typography and wrapped action rows.

---

## 19. Testing Strategy
- **Unit Tests**: Safe tools, feedback ingestion, schema validation, and secret leak detection.
- **Integration Tests**: Live end-to-end verification of `SKILLOSUSERGUIDE_API_KEY` against Gemini.
- **Regression Gates**: `npm run test:adapters`, `npm run test:mcp`, and platform evidence suites.

---

## 20. Risks and Unresolved Questions
- **Upstream Model Outages**: Addressed by graceful offline fallback with instant blueprint copy.
- **Browser Clipboard Permissions**: Addressed by fallback text selection and manual copy buttons.
- **Long-term Cost Scaling**: Addressed by context truncation and token caps.
