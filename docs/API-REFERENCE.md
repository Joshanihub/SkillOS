# SkillOS Labs Inc — API Reference Guide
*Version 6.0.0 | Last Updated: September 2026*

> **Complete API documentation for SkillOS Platform**  
> Interactive documentation: https://founderskillos.xyz/docs/api  
> OpenAPI Specification: https://founderskillos.xyz/openapi.json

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

### API Keys (Recommended)

Generate an API key at: https://founderskillos.xyz/dashboard/keys

**Format:** `sk-os_<random_hash>`

**Usage:**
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

| Plan | Ordinary Skills/Day | Premium Skills/Day | API Requests/Min |
|------|--------------------:|-------------------:|-----------------:|
| Free | 10 | 0 | 30 |
| Pro | 100 | 10 | 60 |
| Team | 500 | 50 | 120 |
| Enterprise | Custom | Custom | Custom |

**Headers:**
- `X-RateLimit-Limit` — maximum requests allowed
- `X-RateLimit-Remaining` — requests remaining in window
- `X-RateLimit-Reset` — UTC timestamp when limit resets

**429 Response:**
```json
{
  "error": "Rate limit exceeded",
  "code": "RATE_LIMIT_EXCEEDED",
  "retryAfter": 60
}
```

---

## Error Handling

All errors follow RULE 7 contract:

```json
{
  "error": "Human-readable error message",
  "code": "SCREAMING_SNAKE_CASE",
  "errorId": "err_1234567890_abc123def"
}
```

### Common Error Codes

| Code | HTTP | Description |
|------|-----:|-------------|
| `UNAUTHENTICATED` | 401 | Missing or invalid authentication |
| `FORBIDDEN` | 403 | Insufficient permissions |
| `NOT_FOUND` | 404 | Resource does not exist |
| `INVALID_INPUT` | 400 | Request validation failed |
| `CONFLICT` | 409 | Resource already exists |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `DATABASE_ERROR` | 503 | Database unavailable |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

---

## Skills API

### List Skills

**Endpoint:** `GET /api/skills`

**Query Parameters:**
- `tier` (integer 0-4) — filter by tier
- `domain` (string) — filter by domain keyword
- `search` (string) — search across names/descriptions
- `skillName` (string) — fetch single skill by name

**Example:**
```bash
curl "https://founderskillos.xyz/api/skills?tier=1&domain=security" \
  -H "Authorization: Bearer sk-os_YOUR_KEY"
```

**Response:**
```json
[
  {
    "id": "skill_abc123",
    "skillName": "security_specialist",
    "displayName": "Security Specialist",
    "version": "v1.0.2",
    "status": "stable",
    "domain": "security",
    "tier": 1,
    "accessLevel": "ordinary",
    "license": "Apache-2.0"
  }
]
```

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

**Response:**
```json
{
  "name": "SkillOS Labs Inc MCP Server",
  "version": "6.0.0",
  "transport": "stateless-json-rpc-over-http",
  "oauth": {
    "authorizationServer": "https://founderskillos.xyz/.well-known/oauth-authorization-server",
    "scopes": ["openid", "mcp:read", "mcp:write"]
  }
}
```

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

**Response:**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "tools": [
      {
        "name": "activate_skill",
        "description": "Activate a SkillOS skill",
        "inputSchema": {
          "type": "object",
          "properties": {
            "skill_name": {
              "type": "string"
            }
          },
          "required": ["skill_name"]
        }
      }
    ]
  }
}
```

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

### Available MCP Tools (45 Total)

**Skill Tools:**
- `list_skills` — browse registry
- `activate_skill` — load SDS artifact
- `get_skill_info` — metadata
- `get_skill_routing` — intelligent routing
- `skill_validate` — SDS compliance check
- `chain_skills` — multi-skill sequences

**Workflow Tools:**
- `create_workflow` — propose workflow
- `workflow_list` — list workflows
- `workflow_run` — execute workflow
- `workflow_status` — check status

**Memory Tools:**
- `memory_save` — store project context
- `memory_search` — retrieve memories
- `memory_project_list` — list projects

**Knowledge Tools:**
- `knowledge_ingest` — add documents
- `knowledge_search` — semantic search
- `knowledge_list` — browse documents

**Decision Tools:**
- `boardroom_submit` — record decisions
- `decision_outcome` — track results
- `alignment_calibration` — AI alignment tracking

**Agent Tools:**
- `create_agent` — spawn agent
- `list_agents` — list agents
- `execute_agent` — run agent task
- `pause_agent` / `resume_agent` / `terminate_agent`

**Connector Tools:**
- `list_connectors` — available connectors
- `connector_status` — connection health
- `connector_test` — test connectivity

**Admin Tools:**
- `audit_log` — system audit trail
- `health_check` — system health
- `get_stats` — platform statistics

---

## Workflows API

### List Workflows

**Endpoint:** `GET /api/workflows`

**Response:**
```json
[
  {
    "id": "wf_abc123",
    "name": "API Development Workflow",
    "status": "ready",
    "triggerType": "manual",
    "createdAt": "2026-09-30T10:00:00Z",
    "updatedAt": "2026-09-30T10:00:00Z"
  }
]
```

### Create Workflow

**Endpoint:** `POST /api/workflows`

**Request:**
```json
{
  "name": "Security Review Workflow",
  "triggerType": "manual",
  "definition": {
    "skills": ["security_specialist", "code_reviewer"],
    "context": "Review authentication implementation"
  }
}
```

**Response:** `201 Created` with workflow object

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

**Public Response:**
```json
{
  "status": "ok",
  "database": "connected",
  "registry": "available",
  "timestamp": "2026-09-30T10:00:00Z",
  "latencyMs": 45
}
```

**Admin Response:** (includes detailed telemetry)
```json
{
  "status": "ok",
  "database": "connected",
  "registry": "available",
  "skillCount": 50,
  "memoryRecords": 1234,
  "redis": "connected",
  "mcpRuntime": "connected",
  "connectors": {
    "totalActive": 25,
    "probedLast24h": 20,
    "neverProbed": 5
  }
}
```

### Monitoring Dashboard

**Endpoint:** `GET /api/admin/monitoring`

**Admin-Only**

**Response:**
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

## SDK Examples

### Node.js / TypeScript

```typescript
import { SkillOSClient } from '@skillos/sdk';

const client = new SkillOSClient({
  apiKey: process.env.SKILLOS_API_KEY,
  baseUrl: 'https://founderskillos.xyz/api'
});

// List skills
const skills = await client.listSkills({ tier: 1, domain: 'security' });

// Activate skill
const artifact = await client.activateSkill('security_specialist');

// Create workflow
const workflow = await client.createWorkflow({
  name: 'Security Review',
  definition: { skills: ['security_specialist'] }
});

// Run workflow
const run = await client.runWorkflow(workflow.id, {
  context: 'Review authentication flow'
});
```

### Python

```python
from skillos import SkillOSClient

client = SkillOSClient(
    api_key=os.environ['SKILLOS_API_KEY'],
    base_url='https://founderskillos.xyz/api'
)

# List skills
skills = client.list_skills(tier=1, domain='security')

# Activate skill
artifact = client.activate_skill('security_specialist')

# Create workflow
workflow = client.create_workflow(
    name='Security Review',
    definition={'skills': ['security_specialist']}
)
```

---

## Webhook Events

Configure webhooks at: https://founderskillos.xyz/dashboard/webhooks

**Available Events:**
- `skill.activated` — skill activation event
- `workflow.completed` — workflow run finished
- `decision.recorded` — decision logged
- `subscription.updated` — plan changed

**Webhook Payload:**
```json
{
  "event": "workflow.completed",
  "timestamp": "2026-09-30T10:00:00Z",
  "data": {
    "workflowId": "wf_abc123",
    "runId": "run_def456",
    "status": "completed"
  }
}
```

**Signature Verification:**
```javascript
const crypto = require('crypto');

function verifyWebhook(payload, signature, secret) {
  const hmac = crypto.createHmac('sha256', secret);
  const digest = hmac.update(payload).digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(digest)
  );
}
```

---

## Support

- **Documentation:** https://founderskillos.xyz/docs
- **Community:** https://founderskillos.xyz/community
- **GitHub:** https://github.com/skillos-labs/skillos
- **Email:** founder@founderskillos.xyz

---

*Last Updated: September 30, 2026*  
*API Version: 6.0.0*  
*License: BSL 1.1 (Platform) / Apache 2.0 (Standards)*
