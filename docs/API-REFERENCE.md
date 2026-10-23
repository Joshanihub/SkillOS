# SkillOS Labs Inc — API Reference Guide
**Status:** Partial reference, source reconciliation in progress
**Last reviewed:** 2026-10-22

> This guide is not a complete API contract. Authentication and request/response shapes vary by route.
> Interactive documentation: https://founderskillos.xyz/docs/api  
> Partial OpenAPI Specification: https://founderskillos.xyz/openapi.json (7 operations as of 2026-10-22)

---

## Table of Contents

1. [Authentication](#authentication)
2. [Rate Limits](#rate-limits)
3. [Error Handling](#error-handling)
4. [Skills API](#skills-api)
5. [MCP Runtime](#mcp-runtime)
6. [Workflows API](#workflows-api)
7. [Knowledge API](#knowledge-api)
8. [Memory API](#memory-api)
9. [Organizations API](#organizations-api)
10. [Admin APIs](#admin-apis)

---

## Authentication

### API Keys

Generate an API key at: https://founderskillos.xyz/dashboard/api-keys

**Format:** `sk-os_<random_hash>`

**Usage on routes that accept API keys (for example, `GET /api/skills` and the MCP gateway):**
```bash
curl https://founderskillos.xyz/api/skills \
  -H "Authorization: Bearer sk-os_YOUR_KEY_HERE"
```

**Key Properties:**
- SHA-256 hashed storage (plaintext shown once only)
- Scopes: `read_only` or `full`
- Expiration: optional TTL
- Last used tracking
- Revocable via dashboard

Bearer API keys are not accepted by every route. For example, the current `/api/workflows` routes require an authenticated SkillOS session. Check the route-specific contract before using a key.

### OAuth 2.0

For third-party integrations, use OAuth 2.0 flow:

1. **Discovery:** `GET /.well-known/oauth-authorization-server`
2. **Register Client:** `POST /api/oauth/register` (RFC 7591 Dynamic Client Registration)
3. **Authorize:** Redirect to `/api/oauth/authorize`
4. **Token:** `POST /api/oauth/token`
5. **Use:** Include access token in `Authorization: Bearer <token>`

**Scopes:**
- `openid` — user identity
- `mcp:read` — read-only MCP tools
- `mcp:write` — full MCP access

---

## Rate Limits

The current application proxy applies a best-effort per-IP request limit in each process: 60 requests per minute for API routes and 30 per minute for authentication routes. Health, Inngest, and billing webhook routes are exempt. The limiter is process-local, so these numbers are not a globally coordinated limit on a horizontally scaled deployment.

The proxy returns `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`; blocked requests also include `Retry-After`. These request limits are separate from daily skill activation entitlements.

Default code-defined daily skill quotas are below. Database `RateLimitPolicy` records can override them, so these defaults do not establish the currently configured production quotas.

| Plan | Ordinary skills/day | Premium skills/day |
|---|---:|---:|
| Free | 50 | 0 |
| Pro | 500 | 50 |
| Team | 2,000 | 200 |
| Enterprise | Unlimited | Unlimited |

**429 Response:**
```json
{
  "error": "Too many requests. Rate limit exceeded, please try again later.",
  "code": "RATE_LIMIT_EXCEEDED"
}
```
Rate-limit headers carry the retry interval; the JSON body does not include `retryAfter`.

---

## Error Handling

Routes using the shared API response helper return this envelope. Some handlers use route-specific `{ "error", "code" }` JSON, so check the individual route contract:

```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "That resource could not be found.",
    "retryable": false,
    "requestId": "req_..."
  }
}
```

### Example Error Codes

These are examples, not a universal error catalog. Route handlers use different codes and response envelopes.

| Code | HTTP | Description |
|------|-----:|-------------|
| `UNAUTHORIZED` | 401 | Missing or invalid authentication |
| `FORBIDDEN` | 403 | Insufficient permissions |
| `NOT_FOUND` | 404 | Resource does not exist |
| `VALIDATION_ERROR` | 400 | Request validation failed |
| `DB_UNREACHABLE` | 503 | Database unavailable in routes using the shared response helper |
| `SERVICE_UNAVAILABLE` | 503 | Service unavailable |
| `RATE_LIMITED` or `RATE_LIMIT_EXCEEDED` | 429 | Too many requests; exact code depends on route/proxy |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

---

## Skills API

### List Skills

**Endpoint:** `GET /api/skills`

**Query Parameters:**
- `tier` (integer 0-4) — filter by tier
- `domain` (string) — filter by domain keyword
- `q` (string) — search across skill name, display name, and domain
- `skillName` (string) — fetch single skill by name

**Example:**
```bash
curl "https://founderskillos.xyz/api/skills?tier=1&domain=security&q=security" \
  -H "Authorization: Bearer sk-os_YOUR_KEY"
```

**Response:**
```json
[
  {
    "skillName": "security_specialist",
    "displayName": "Security Specialist",
    "version": "v1.0.2",
    "status": "stable",
    "domain": "security",
    "tier": 1,
    "accessLevel": "ordinary",
    "license": "Apache-2.0",
    "filePath": "registry/skills/security_specialist.md"
  }
]
```

The endpoint returns a JSON array. Each item contains skill metadata; authenticated requests may include artifact content. An empty array means no rows match the current database-backed catalog filters; it does not by itself mean the endpoint failed.

### Get Skill Graph

**Endpoint:** `GET /api/skills/graph`

**Query Parameters:**
- `center` (string) — skill name to center ego graph on
- `depth` (integer 1-3) — relationship depth

**Response:**
```json
{
  "nodes": [
    {
      "id": "security_specialist",
      "name": "Security Specialist",
      "tier": 1,
      "domain": "security"
    }
  ],
  "edges": [
    {
      "source": "security_specialist",
      "target": "software_architect",
      "type": "INFORMS"
    }
  ]
}
```

---

## MCP Runtime

### Protocol Discovery

**Endpoint:** `GET /api/mcp`

`GET /api/mcp` returns protocol discovery fields including `status`, `service`, `version`, `protocolVersion`, live `toolsCount` and `skillsCount`, endpoint URLs, OAuth discovery, and `transport`. The deployed handler advertises `stateless-streamable-http`; counts and tool descriptors are dynamic, so use this response and `tools/list` as the live source of truth.

### Execute MCP Tools

**Endpoint:** `POST /api/mcp`

**Format:** JSON-RPC 2.0

#### List Available Tools

**Request:**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/list"
}
```

**Response:** JSON-RPC `result.tools` contains the tools and input schemas exposed by the deployed server to the authenticated caller. The list can change with server code and authorization; this guide does not publish a fixed inventory.

#### Activate Skill

**Request:**
```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "activate_skill",
    "arguments": {
      "skill_name": "software_architect"
    }
  }
}
```

**Response:**
```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "# Software Architect v1.0.3\n\n## Component 1: Identity\n..."
      }
    ]
  }
}
```

The available tools are determined by the current server build and caller authorization. Discover them with JSON-RPC `tools/list`; do not rely on a cached tool count or inventory.

---

## Workflows API

### List Workflows

**Endpoint:** `GET /api/workflows`

**Authentication:** requires an authenticated SkillOS session; the current handler does not accept a bearer API key.

**Response:**
```json
{ "workflows": [] }
```

### Create Workflow

**Endpoint:** `POST /api/workflows`

**Authentication:** requires an authenticated SkillOS session; the current handler does not accept a bearer API key.

**Request:**
```json
{
  "name": "Security Review Workflow",
  "triggerType": "manual",
  "skillName": "security_specialist",
  "steps": ["security_specialist", "code_reviewer"],
  "outcome": "Review the authentication implementation",
  "requiresApproval": true
}
```

`name`, `triggerType`, `skillName`, and `outcome` are required. The first step must equal `skillName`; every step must have a verified executable artifact. A successful response is `201 Created` with `{ "workflow": ... }`. The handler obtains the owner from the authenticated session.

### Get Workflow

**Endpoint:** `GET /api/workflows/{workflowId}`

### Update Workflow

**Endpoint:** `PATCH /api/workflows/{workflowId}`

### Delete Workflow

**Endpoint:** `DELETE /api/workflows/{workflowId}`

### List Workflow Runs

**Endpoint:** `GET /api/workflows/{workflowId}/runs`

### Create Workflow Run

**Endpoint:** `POST /api/workflows/{workflowId}/runs`

This route also requires an authenticated SkillOS session. Its JSON body is `{ "input": { ... } }`; an approval-gated workflow returns an `awaiting_approval` run and is not dispatched. Queue delivery failures return HTTP 503 with an actionable code; check run status before retrying.

---

## Knowledge API

### Ingest Document

**Endpoint:** `POST /api/knowledge/ingest`

**Request:**
```json
{
  "url": "https://example.com/technical-doc.html",
  "title": "Technical Documentation",
  "sourceId": "manual-upload",
  "authorityScore": 85,
  "ttlDays": 30
}
```

**Response:** `202 Accepted`
```json
{
  "message": "Document queued for ingestion",
  "jobId": "job_abc123"
}
```

### Search Knowledge

**Endpoint:** `GET /api/knowledge`

**Query Parameters:**
- `q` (string) — search query
- `sourceType` (string) — filter by source
- `limit` (integer) — max results

---

## Memory API

### Save Memory

**Endpoint:** `POST /api/memory`

**Request:**
```json
{
  "projectId": "my-api-project",
  "category": "technical",
  "content": "Use JWT for authentication",
  "tags": ["auth", "security"]
}
```

### Search Memory

**Endpoint:** `GET /api/memory`

**Query Parameters:**
- `projectId` (string) — filter by project
- `tags` (string) — comma-separated tags
- `search` (string) — text search

---

## Organizations API

### List Organizations

**Endpoint:** `GET /api/orgs`

### Create Organization

**Endpoint:** `POST /api/orgs`

**Request:**
```json
{
  "name": "Acme Corp Engineering",
  "slug": "acme-eng"
}
```

### Add Member

**Endpoint:** `POST /api/orgs/{orgId}/members`

### List Organization Agents

**Endpoint:** `GET /api/orgs/{orgId}/agents`

---

## Admin APIs

### Health Check

**Endpoint:** `GET /api/health`

**Current repository response:** public callers receive sanitized fields such as `status`, `database`, `registry`, `skillCatalog`, `casStorage`, `degradedServices`, `latencyMs`, `timestamp`, and a sanitized `services` summary. Healthy responses use HTTP 200; degraded responses use HTTP 207; an unhandled database probe failure uses HTTP 503. Public callers do not receive row counts or topology.

An authenticated admin or platform owner receives additional live fields: `dbCircuitState`, `skillCount`, `skillsInRegistry`, `memoryRecords`, `redis`, `mcpEndpointReachability`, `mcpRuntime`, and `connectors`. `mcpEndpointReachability: reachable_unverified` confirms only anonymous endpoint reachability; `mcpRuntime` remains `authenticated_tool_execution_unverified` until an authenticated tool call is checked. Counts and status values are live data, not constants.

### Monitoring Dashboard

**Endpoint:** `GET /api/admin/monitoring`

**Admin-Only**

**Response:**

The following values are illustrative only; this endpoint returns live metrics.

```json
{
  "timestamp": "2026-09-30T10:00:00Z",
  "database": {
    "healthy": true,
    "latencyMs": 45
  },
  "metrics": {
    "timings": {
      "db.query": {
        "count": 1234,
        "avg": 23.5,
        "p95": 45.2,
        "p99": 78.1
      }
    },
    "counters": {
      "skill.activation": 567,
      "api.request": 1234
    }
  },
  "errors": {
    "total": 12,
    "byCategory": {
      "validation": 8,
      "not_found": 4
    },
    "bySeverity": {
      "low": 10,
      "medium": 2
    }
  },
  "cache": {
    "skills": {
      "size": 45,
      "maxSize": 200
    }
  },
  "system": {
    "nodeVersion": "v22.0.0",
    "uptime": 86400,
    "memoryUsage": {
      "heapUsed": 123456789
    }
  }
}
```

### User Management

**Endpoint:** `GET /api/admin/users`

**Query Parameters:**
- `page` (integer) — page number
- `limit` (integer) — results per page
- `search` (string) — search query
- `plan` (string) — filter by plan
- `role` (string) — filter by role

### Export Users

**Endpoint:** `GET /api/admin/users/export`

**Response:** CSV file download

---

## Client Libraries and Authentication

This repository does not define a public JavaScript or Python client package. The internal `SkillOSClient` documented in `docs/SDK-GUIDE.md` is a Prisma-backed server module, not a remote client. Do not use it as an API-key authentication boundary.

`GET /api/skills` accepts a SkillOS bearer API key or an authenticated session. The workflow REST routes currently require an authenticated SkillOS session and do not accept bearer API keys. The MCP gateway has its own API-key and OAuth authorization flow; use its discovery response and `/.well-known/oauth-authorization-server` metadata for the current contract.

`GET /api/skills` reads the database-backed catalog. An empty array means no rows match the request filters; it does not by itself mean that the endpoint failed.

For the internal SDK integration suite, use `cd platform; npm run test:mcp` only with the prepared loopback Docker database. The wrapper pins Prisma URLs to local Postgres but does not start, reset, or seed it. Do not point the suite at Neon or production.

---

## Outbound Webhooks

The current source does not include a customer-managed webhook subscription page, event subscription store, or the `skill.activated`, `workflow.completed`, `decision.recorded`, and `subscription.updated` delivery pipeline described by the previous version of this section. Incoming billing-provider webhooks are separate. The environment-controlled decision audit sink is not a customer webhook product.

---

## Support

- **Documentation:** https://founderskillos.xyz/docs
- **Community:** https://founderskillos.xyz/community
- **GitHub:** https://github.com/skillos-labs/skillos
- **Email:** founder@founderskillos.xyz

---

*Last reviewed: October 22, 2026*
*OpenAPI metadata version: 6.0.0 (the published spec currently lists 7 operations)*
*License: BSL 1.1 (Platform) / Apache 2.0 (Standards)*
