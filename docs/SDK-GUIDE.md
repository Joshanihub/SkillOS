# SkillOS Labs Inc Internal Client SDK Reference (v1.1.0)

The SkillOS Labs Inc platform contains an internal server-side TypeScript client for activating skills,
querying the registry, running workflows, ingesting knowledge, checking entitlements, and
reading the Decision Accountability Ledger.

This module is implemented in `platform/src/lib/sdk.ts`, uses Prisma directly, and is not an external HTTP client. This repository does not define or publish a standalone SDK package. External consumers should use the documented HTTP API or MCP gateway; authentication is enforced by each route and is not uniform across the API.
Errors wrapped by the module use `SkillOSError` with a `SCREAMING_SNAKE_CASE` `.code` property. Some database or Inngest errors can propagate directly from their clients.

**Security boundary:** this is trusted server-side code. It does not authenticate callers. A route or server job must establish the caller and enforce authorization, entitlements, and tenant scope before invoking methods that access private or privileged data.

---

## Internal initialization

```typescript
import { SkillOSClient } from "@/lib/sdk";

const client = new SkillOSClient({
  region: "eu-west-1", // Response metadata only; does not route database or network requests
});
```

---

## 3. Method Reference

### `activateSkill(options)`

Retrieve the SDS governance system prompt for a named skill.

```typescript
const activation = await client.activateSkill({
  skillName: "software-architect", // Required. Hyphenated or underscore form both work.
});

// activation.systemPrompt → Full SDS Component 2–13 markdown
// activation.version      → Semantic version string e.g. "1.2.0"
// activation.allowed      → true only means the registry artifact loaded; not subscription access
// activation.region       → echoes the configured metadata label
```

This method does not authenticate the caller or enforce skill entitlements. Apply those checks at the calling route before returning or using the artifact for a user.

**Error codes:** `SKILL_NOT_FOUND` · `SKILL_CONTENT_MISSING`

---

### `listSkills(options?)`

Query the live registry. Returns up to `limit` skills (default 100), ordered by tier ASC, displayName ASC.

```typescript
const skills = await client.listSkills({
  tier: 1, // Optional: 1 | 2
  domain: "Healthcare", // Optional: substring match (case-insensitive)
  accessLevel: "ordinary", // Optional: ordinary | premium | enterprise_only
  search: "security", // Optional: matches displayName or domain
  limit: 20, // Optional: default 100
});

// skills[0].skillName, .displayName, .version, .tier, .domain, .accessLevel
```

**Error codes:** `REGISTRY_UNAVAILABLE`

---

### `createWorkflow(options)`

Persist a workflow definition with one or more skill steps. Returns immediately with the draft
workflow ID. Execution is separate (see `runWorkflow`).

```typescript
const workflow = await client.createWorkflow({
  name: "Threat Model Pipeline",
  description: "Multi-skill security review", // Optional
  skills: ["software-architect", "security-principles"], // Required: 1+ skill names
  outcome: "Produce a STRIDE threat model",
  triggerType: "manual", // Optional: manual | github_issue | pull_request | research_request
  delivery: "none", // Optional: slack | none
  requiresApproval: true, // Optional: default true
  userId: "user-cuid", // Required
});

// workflow.workflowId  → Persisted Workflow record ID
// workflow.status      → "draft"
```

**Error codes:** `VALIDATION_ERROR` · `WORKFLOW_PERSIST_FAILED`

---

### `runWorkflow(options)`

Creates an owner-scoped `WorkflowRun`. Approval-gated workflows return as `awaiting_approval` and
are not dispatched. Other eligible runs return as `queued` only after Inngest accepts the event.
Queue delivery failures are reported as `failed`, the worker's current status, or
`dispatch_unconfirmed`; check run status before retrying.

```typescript
const run = await client.runWorkflow({
  workflowId: workflow.workflowId,
  input: { ticketUrl: "https://github.com/org/repo/issues/42" }, // Optional JSON
  userId: "user-cuid",
});

// run.runId    → WorkflowRun record ID for status polling
// run.status   → "awaiting_approval", "queued", "failed", or the current/unconfirmed status
// run.queuedAt → ISO timestamp
```

**Error codes:** `EXECUTION_DISABLED` · `WORKFLOW_NOT_FOUND` · `WORKFLOW_ARCHIVED` · `WORKFLOW_NOT_READY` · `RUN_QUOTA_EXCEEDED` · `RUN_QUOTA_UNAVAILABLE`. Queue delivery state is returned in `dispatchState` when dispatch does not complete.

---

### `ingestKnowledge(options)`

Inject a document into the grounded knowledge store.

- **URL mode** → fires an async Inngest scrape event. Returns `status: "queued"`.
- **Text mode** → synchronously persists the record. Returns `status: "persisted"` + `documentId`.

```typescript
// URL mode (async)
await client.ingestKnowledge({
  url: "https://owasp.org/www-project-top-ten/",
  title: "OWASP Top Ten",
  authorityScore: 90,
  ttlDays: 90,
});

// Text mode (synchronous)
const result = await client.ingestKnowledge({
  title: "Internal API Security Policy",
  text: "All APIs must validate JWT tokens via the central auth service...",
  sourceId: "internal-policy",
  authorityScore: 80,
  metadata: { vertical: "fintech", region: "eu" },
});

// result.documentId → KnowledgeDocument.id for future reference
```

**Error codes:** `VALIDATION_ERROR` · `KNOWLEDGE_PERSIST_FAILED`

---

### `getProjectMemory(userId, query?)`

Query per-user project memory records. Includes both user-owned records and globally seeded records.

```typescript
const memories = await client.getProjectMemory("user-cuid", {
  category: "adr", // Optional: exact category match
  search: "database", // Optional: full-text across title, content, tags
  tag: "performance", // Optional: single tag match
  tags: ["perf", "infra"], // Optional: any-of tag match (ignored if tag is set)
});

// memories[0].id, .title, .category, .content, .tags, .timestamp, .region
```

Returns `[]` when no records match. Database errors propagate from Prisma.

---

### `checkEntitlement(options)`

Check whether a user may activate a skill at a given access level, respecting daily quotas and
org-pooled limits for team plans.

```typescript
const entitlement = await client.checkEntitlement({
  userId: "user-cuid",
  plan: "pro", // free | pro | team | enterprise
  orgId: "org-cuid", // Optional: required for team quota pooling
  skillAccessLevel: "premium", // ordinary | premium | enterprise_only
  skillName: "fintech-analyst", // Optional: for audit logging
});

// entitlement.allowed    → boolean
// entitlement.remaining  → remaining activations today
// entitlement.dailyQuota → configured daily limit
// entitlement.resetAt    → UTC reset time
```

**Error codes:** `ENTITLEMENT_CHECK_FAILED`

---

### `getDecisionSummary()`

Aggregate alignment statistics from the Decision Accountability Ledger.

Returns `alignmentRate: null` until ≥ 10 evaluated decisions exist (insufficient evidence guard).

```typescript
const summary = await client.getDecisionSummary();

// summary.total           → Non-demo DecisionRecord rows
// summary.aligned         → Count where alignedWithAi === true
// summary.overrideCount   → Count where alignedWithAi === false
// summary.inconclusiveCount → Count with no recorded outcome yet
// summary.alignmentRate   → e.g. 87.5 (%) or null if < 10 records
```

**Error codes:** `DECISION_LEDGER_UNAVAILABLE`

---

## 4. Error Handling

All errors are instances of `SkillOSError` with a SCREAMING_SNAKE_CASE `.code`:

```typescript
import { SkillOSClient, SkillOSError } from "@/lib/sdk";
const client = new SkillOSClient();

try {
  await client.activateSkill({ skillName: "unknown-skill" });
} catch (error) {
  if (error instanceof SkillOSError) {
    console.error(error.code); // "SKILL_NOT_FOUND"
    console.error(error.message); // Descriptive diagnostic message
  }
}
```

| Code | Method | Condition |
| --- | --- | --- |
| `SKILL_NOT_FOUND` | `activateSkill` | Skill name not in registry |
| `SKILL_CONTENT_MISSING` | `activateSkill` | Skill exists but has no loadable body |
| `REGISTRY_UNAVAILABLE` | `listSkills` | Database query failed |
| `VALIDATION_ERROR` | `createWorkflow`, `ingestKnowledge` | Invalid arguments |
| `WORKFLOW_PERSIST_FAILED` | `createWorkflow` | Database write failed |
| `EXECUTION_DISABLED` | `runWorkflow` | Workflow execution is disabled in this environment |
| `WORKFLOW_NOT_FOUND` | `runWorkflow` | No workflow matches the ID and owner |
| `WORKFLOW_ARCHIVED`, `WORKFLOW_NOT_READY` | `runWorkflow` | Workflow state is not runnable |
| `RUN_QUOTA_EXCEEDED`, `RUN_QUOTA_UNAVAILABLE` | `runWorkflow` | Daily quota reached or unavailable |
| `KNOWLEDGE_PERSIST_FAILED` | `ingestKnowledge` | Database write failed |
| `ENTITLEMENT_CHECK_FAILED` | `checkEntitlement` | Entitlement query failed |
| `DECISION_LEDGER_UNAVAILABLE` | `getDecisionSummary` | Decision ledger query failed |

---

## 5. Running the Test Suite

```bash
cd platform
npm run test:mcp
```

This integration suite uses real Prisma records. The repository wrapper pins both connection URLs to its loopback Docker Postgres database, but it does not start, reset, or seed that database. Prepare the local test database first; never point this suite at Neon or production.

---

## 6. Configuration

| Option | Default | Description |
| --- | --- | --- |
| `region` | `"global"` | Response metadata label only; it does not authenticate or route requests. |

---

## 7. Data Residency

Pass `region` only when a response metadata label is useful. The internal module does not select a
regional database or route network traffic. Database access uses the platform's server-side Prisma
configuration; a region label does not establish data residency.
