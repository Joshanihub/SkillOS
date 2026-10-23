# SkillOS Labs Inc — Anthropic Remote MCP Directory Submission Package

> **DRAFT — NOT READY FOR SUBMISSION.** This is a historical capability inventory, not a verified description of the current MCP endpoint. The tool list, pricing, execution, audit, and verification claims require reconciliation with current code and authenticated production checks before external use.

This document contains the official technical specification, configuration metadata, and copy for submitting SkillOS Labs Inc to Anthropic's **Pre-Built Remote MCP Integrations Directory** (so users can connect SkillOS Labs Inc in Claude by browsing the pre-built directory without manually typing an endpoint URL).

---

## 1. Integration Identity

| Property | Value |
|---|---|
| **Connector Name** | SkillOS Labs Inc |
| **Provider** | SkillOS Labs Inc Inc. |
| **Official Website** | https://founderskillos.xyz |
| **Privacy Policy** | https://founderskillos.xyz/privacy |
| **Terms of Service** | https://founderskillos.xyz/terms |
| **Category** | Developer Tools & AI Skills |
| **Icon URL** | https://founderskillos.xyz/icon.jpg |
| **Short Description** | Draft only; replace after current production capabilities are independently checked. |
| **Detailed Description** | Draft only; the historical feature, tier, and count claims in this package have not been verified against the current production endpoint. |

---

## 2. Remote MCP Endpoint Specifications

| Endpoint Type | URL |
|---|---|
| **MCP Streamable HTTP Endpoint** | `https://founderskillos.xyz/api/mcp` |
| **MCP Protocol Version** | `2024-11-05` |
| **MCP Transport** | Stateless JSON-RPC 2.0 over HTTP (`POST /api/mcp`) |
| **Discovery / Health Check** | `GET https://founderskillos.xyz/api/mcp` |

---

## 3. OAuth 2.0 & OpenID Connect Discovery

SkillOS Labs Inc implements RFC 6749, RFC 7591 (DCR), RFC 8414 (OAuth Server Metadata), OpenID Connect Discovery, and the IETF Client ID Metadata Document (CIMD) draft.

| Specification | Endpoint |
|---|---|
| **OIDC Discovery** | `https://founderskillos.xyz/.well-known/openid-configuration` |
| **OAuth 2.0 Server Metadata** | `https://founderskillos.xyz/.well-known/oauth-authorization-server` |
| **Authorization Endpoint** | `https://founderskillos.xyz/api/oauth/authorize` |
| **Token Endpoint** | `https://founderskillos.xyz/api/oauth/token` |
| **Dynamic Client Registration (DCR)** | `https://founderskillos.xyz/api/oauth/register` |
| **Token Revocation** | `https://founderskillos.xyz/api/oauth/revoke` |
| **UserInfo Endpoint** | `https://founderskillos.xyz/api/oauth/userinfo` |
| **JWKS Endpoint** | `https://founderskillos.xyz/api/oauth/jwks` |

---

## 4. Claude Authentication Modes Supported

1. **Sign in now (OAuth 2.0 Authorization Code + PKCE)**:
   - Users are prompted to authenticate with GitHub or Google via SkillOS Labs Inc before calling any tool.
   - Code challenge method: `S256` only (enforces secure PKCE).
   - Token type: `Bearer` (HS256 signed JWT, 1-hour expiration with 30-day rotating refresh tokens).

2. **Sign in when needed**:
   - Claude connects to `https://founderskillos.xyz/api/mcp` without credentials. Public tools and registry discovery remain available.
   - When a protected or enterprise skill is activated, the server emits HTTP 401 with `WWW-Authenticate: Bearer realm="https://founderskillos.xyz/api/mcp"` to prompt sign-in.

3. **Client Identity Metadata Document (CIMD / Claude Published Identity)**:
   - SkillOS Labs Inc natively supports Anthropic's hosted client identity URL as `client_id` (e.g. `https://claude.ai/oauth/client_metadata.json`), dynamically fetching and verifying redirect URIs.

4. **Dynamic Client Registration (RFC 7591)**:
   - If Claude connects via automated registration, `POST /api/oauth/register` automatically provisions a client ID with loopback and Claude redirect URI support.

---

## 5. Supported Scopes

| Scope | Description |
|---|---|
| `openid` | OpenID Connect identity assertion |
| `profile` | Display name, avatar, account identifier |
| `email` | User email address verification |
| `mcp:read` | Inspect skill registry, query domain definitions, and verify signatures |
| `mcp:write` | Activate skills, execute workflow pipelines, and ingest knowledge |
| `mcp:admin` | Administrative platform controls and rate limit policy management |

---

## 6. Complete Tool Surface Exposed to Claude (45 Canonical Tools)

SkillOS Labs Inc exposes 45 canonical tools over JSON-RPC 2.0 (`POST /api/mcp`), grouped by capability tier and operational domain:

### A. Skill Discovery & Execution
- `list_skills`: Discover and filter skills across Tier 0 (Foundational), Tier 1 (Domain), Tier 2 (Integration), Tier 3 (Quality), and Tier 4 (Meta).
- `activate_skill`: Activate a skill for the conversation context; returns SDS v1.1 prompt and operational constraints.
- `get_skill_info`: Retrieve detailed skill metadata, compliance score, failure modes, and contract definitions.
- `get_skill_routing`: Route an arbitrary user prompt or task query to the optimal skill specialist.
- `chain_skills`: Execute multi-skill sequential workflows with typed collaboration handoff contracts.
- `skill_version_history`: Query change logs and semantic version revisions for any registry skill.

### B. Autonomous Workflows & Automation
- `create_workflow`: Propose a validated multi-skill pipeline graph tailored to a specific task statement.
- `workflow_list`: Query defined platform workflows, templates, and execution states.
- `workflow_trigger`: Launch an asynchronous workflow execution run with input parameters.
- `workflow_pause`: Pause or intervene in an active workflow execution run.

### C. Knowledge Synthesis & Memory
- `knowledge_search`: Semantic hybrid search over founder-curated and enterprise knowledge bases.
- `knowledge_query`: Query structured knowledge graph entities and domain documentation.
- `knowledge_add`: Ingest new markdown, technical manuals, or operational documentation.
- `knowledge_share`: Securely share knowledge snippets across organizational boundaries.
- `knowledge_crawl`: Trigger automated background documentation crawling and embedding ingestion.
- `research_query`: Execute deep technical research queries across cross-domain indices.
- `research_share`: Publish and bookmark structured research outputs.
- `memory_search`: Retrieve contextual interaction memories and historical session decisions.

### D. Tool Connectors
- `list_connectors`: List all available external integrations (GitHub, PostgreSQL, Supabase, Neon, Paystack, M-Pesa, Slack, Resend).
- `test_connector`: Validate connectivity, authentication, and endpoint health for any connector.
- `connector_status`: Inspect live operational status, latency metrics, and error rates of configured connectors.

### E. Autonomous Agents
- `create_agent`: Provision a persistent autonomous agent with role, system prompt, tool permissions, and model parameters.
- `list_agents`: Enumerate configured agents, active states, and execution metrics.
- `execute_agent`: Run an autonomous agent execution cycle with an input objective.
- `get_agent_status`: Inspect live execution telemetry, health, and heartbeat status.
- `pause_agent`: Pause a running agent lifecycle loop.
- `resume_agent`: Resume a suspended agent execution context.
- `terminate_agent`: Safely terminate an active agent instance and flush memory buffers.
- `get_agent_logs`: Historical inventory entry; current MCP tool availability and log guarantees are unverified.

### F. Quality, Evaluation & Governance
- `skill_validate`: Run rigorous 13-point SDS v1.1 structural validation against skill source definitions.
- `skill_evaluate`: Execute automated multi-model benchmark evaluation test suites.
- `skill_publish`: Submit a validated skill definition to the marketplace registry.
- `skill_contribute`: Submit a community skill contribution or pull request for review.
- `deployment_validate`: Validate deployment environment against the Deployment Constitution Standard (DCS).
- `system_health`: Query real-time platform layer status, database pools, and 7-layer health scan scores.

### G. Decision Accountability & Organization
- `decision_log`: Record caller-submitted decision details; records are not immutable or independently verified.
- `decision_history`: Audit past architectural, operational, or business decisions.
- `audit_log`: Query application-recorded administrative events; the database table is not independently tamper-evident.
- `org_members`: List and manage organizational team members and role entitlements.
- `user_context`: Inspect current session identity, active subscription tier, and quota allowances.
- `marketplace_search`: Search public and community skills by rating, downloads, and industry vertical.

### H. Boardroom Governance & Cryptographic Provenance
- `boardroom_submit`: Submit an architectural or strategic decision proposal to the automated multi-agent governance board.
- `decision_outcome`: Retrieve voting consensus, dissenting opinions, and final policy resolutions.
- `alignment_calibration`: Measure alignment confidence score against the SkillOS Constitution and SDS specifications.
- `provenance_verify`: Verify the source-integrity digest of an available skill artifact; it does not verify execution receipts or author identity.

---

## 7. Submission Steps

1. **Access Anthropic Partner Portal**: Navigate to the Anthropic Remote MCP Directory submission form.
2. **Submit Metadata & URLs**:
   - Connector Name: `SkillOS Labs Inc`
   - Remote MCP Endpoint: `https://founderskillos.xyz/api/mcp`
   - OIDC Discovery: `https://founderskillos.xyz/.well-known/openid-configuration`
   - Icon URL: `https://founderskillos.xyz/icon.jpg`
   - Privacy Policy: `https://founderskillos.xyz/privacy`
   - Terms: `https://founderskillos.xyz/terms`
3. **Verify Auth Mode**:
   - OAuth 2.0 Authorization Code Flow with PKCE (`S256`).
   - Dynamic Client Registration (RFC 7591) enabled at `https://founderskillos.xyz/api/oauth/register`.
   - Claude Client Identity Document (CIMD) verified.
4. **Attach Pre-Flight Verification Report**: Include output of automated verification test suite (`npm run verify:anthropic`).

---

## 8. Automated Pre-Flight & Reviewer Verification

Anthropic certification engineers can verify the live endpoints with the following commands:

### A. Run Automated Pre-Flight Suite
```bash
cd platform && npm run verify:anthropic
```
*Expected: 8/8 checks pass with 0 errors.*

### B. Query Live MCP Tools via JSON-RPC
```bash
curl -X POST https://founderskillos.xyz/api/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc": "2.0", "id": 1, "method": "tools/list"}'
```
*Expected: JSON-RPC 2.0 response with 45 tools and complete input schemas.*

### C. Execute Public Capability (list_skills)
```bash
curl -X POST https://founderskillos.xyz/api/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "list_skills", "arguments": {"tier": 0}}}'
```
*Expected: JSON-RPC 2.0 response returning foundational SDS v1.1 skill definitions.*

### D. Verify OIDC Discovery
```bash
curl -s https://founderskillos.xyz/.well-known/openid-configuration | jq .
```
*Expected: Valid OIDC JSON with issuer `https://founderskillos.xyz` and PKCE `S256` support.*

