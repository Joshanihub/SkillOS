# SkillOS — Anthropic Remote MCP Directory Submission Package

This document contains the official technical specification, configuration metadata, and copy for submitting SkillOS to Anthropic's **Pre-Built Remote MCP Integrations Directory** (so users can connect SkillOS in Claude by browsing the pre-built directory without manually typing an endpoint URL).

---

## 1. Integration Identity

| Property | Value |
|---|---|
| **Connector Name** | SkillOS |
| **Provider** | SkillOS Inc. |
| **Official Website** | https://founderskillos.xyz |
| **Privacy Policy** | https://founderskillos.xyz/privacy |
| **Terms of Service** | https://founderskillos.xyz/terms |
| **Category** | Developer Tools & AI Skills |
| **Icon URL** | https://founderskillos.xyz/icon.jpg |
| **Short Description** | Production-grade AI skills, autonomous workflow execution, and multi-tier domain intelligence for Claude. |
| **Detailed Description** | SkillOS equips Claude with 50+ standardized skills across 5 tiers (Tier 0 to Tier 4) adhering to the Skill Definition Standard (SDS v1.1). Features autonomous workflow execution, multi-model evaluation, domain-specific intelligence (healthcare, fintech, legal), and real-time knowledge synthesis. |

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

SkillOS implements RFC 6749, RFC 7591 (DCR), RFC 8414 (OAuth Server Metadata), OpenID Connect Discovery, and the IETF Client ID Metadata Document (CIMD) draft.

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
   - Users are prompted to authenticate with GitHub or Google via SkillOS before calling any tool.
   - Code challenge method: `S256` only (enforces secure PKCE).
   - Token type: `Bearer` (HS256 signed JWT, 1-hour expiration with 30-day rotating refresh tokens).

2. **Sign in when needed**:
   - Claude connects to `https://founderskillos.xyz/api/mcp` without credentials. Public tools and registry discovery remain available.
   - When a protected or enterprise skill is activated, the server emits HTTP 401 with `WWW-Authenticate: Bearer realm="https://founderskillos.xyz/api/mcp"` to prompt sign-in.

3. **Client Identity Metadata Document (CIMD / Claude Published Identity)**:
   - SkillOS natively supports Anthropic's hosted client identity URL as `client_id` (e.g. `https://claude.ai/oauth/client_metadata.json`), dynamically fetching and verifying redirect URIs.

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

## 6. Primary Tool Surface Exposed to Claude

- `skills_list`: Discover active skills across Tier 0 (Core), Tier 1 (Professional), Tier 2 (Domain), Tier 3 (Enterprise), and Tier 4 (Autonomous).
- `skills_activate`: Activate a skill for current conversation context.
- `skills_inspect`: Retrieve complete Skill Definition Standard (SDS) markdown, prompt contracts, and input/output schemas.
- `workflow_run`: Execute structured multi-step pipelines with human-in-the-loop approvals.
- `knowledge_search`: Semantic hybrid search over founder-curated and platform knowledge.
- `platform_health`: Query real-time platform layer status and diagnostic scores.

---

## 7. Submission Steps

1. Visit Anthropic Partner Integration Portal / Remote MCP Directory application.
2. Provide the URLs and identity information specified in Sections 1–3.
3. Supply test account or test OAuth credentials for Anthropic integration reviewers.
4. Once approved, SkillOS will appear directly under Claude's pre-built **Connectors** catalog.
