# SkillOS Labs Inc Internal Client SDK Reference (v1.1.0)

The SkillOS Labs Inc platform contains an internal server-side TypeScript client for activating skills,
querying the registry, running workflows, ingesting knowledge, checking entitlements, and
reading the Decision Accountability Ledger.

This module is implemented in `platform/src/lib/sdk.ts`, uses Prisma directly, and is not published as a standalone npm package. The npm package named `@skillos/sdk` is a separate product; do not use it for this platform. External consumers should use the documented HTTP API or MCP gateway.
Errors wrapped by the module use `SkillOSError` with a `SCREAMING_SNAKE_CASE` `.code` property. Some database or Inngest errors can propagate directly from their clients.

---

## Internal initialization

```typescript
import { SkillOSClient } from "@/lib/sdk";

const client = new SkillOSClient({
  apiKey: process.env.SKILLOS_API_KEY, // "sk-os_live_..."
  region: "eu-west-1", // Data residency: eu-west-1 | africa-nairobi | us-east-1 | global
});
```

---

## 3. Method Reference

### `activateSkill(options)`

Retrieve the SDS governance system prompt for a named skill.

```typescript
const activation = await client.activateSkill({
  skillName: "software-architect", // Required. Hyphenated or underscore form both work.
  temperatureMode: "conservative", // Optional: conservative | balanced | creative
  accessLevel: "ordinary", // Optional: ordinary | premium | enterprise_only
});

// activation.systemPrompt → Full SDS Component 2–13 markdown
// activation.version      → Semantic version string e.g. "1.2.0"
// activation.allowed      → true
// activation.region       → echoes your client region
```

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

Enqueue a workflow execution run. Creates a `WorkflowRun` in `"queued"` state, then fires the
Inngest `workflow/run.queued` event for durable step execution. Non-blocking — returns immediately.

```typescript
const run = await client.runWorkflow({
  workflowId: workflow.workflowId,
  input: { ticketUrl: "https://github.com/org/repo/issues/42" }, // Optional JSON
  userId: "user-cuid",
});

// run.runId    → WorkflowRun record ID for status polling
// run.status   → "queued"
// run.queuedAt → ISO timestamp
```

**Error codes:** `WORKFLOW_NOT_FOUND` · `QUEUE_DISPATCH_FAILED` (run is still created)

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

**Never throws** — returns `[]` on empty results or unavailable DB.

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

// summary.total           → All DecisionRecord rows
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

| Code                          | Method                              | Condition                                  |
| ----------------------------- | ----------------------------------- | ------------------------------------------ |
| `SKILL_NOT_FOUND`             | `activateSkill`                     | Skill name not in registry                 |
| `SKILL_CONTENT_MISSING`       | `activateSkill`                     | Skill exists but has no body (sync needed) |
| `REGISTRY_UNAVAILABLE`        | `listSkills`                        | Database connection failure                |
| `VALIDATION_ERROR`            | `createWorkflow`, `ingestKnowledge` | Invalid arguments                          |
| `WORKFLOW_PERSIST_FAILED`     | `createWorkflow`                    | Database write failure                     |
| `WORKFLOW_NOT_FOUND`          | `runWorkflow`                       | Invalid workflowId                         |
| `KNOWLEDGE_PERSIST_FAILED`    | `ingestKnowledge`                   | Database write failure                     |
| `ENTITLEMENT_CHECK_FAILED`    | `checkEntitlement`                  | Database unavailable                       |
| `DECISION_LEDGER_UNAVAILABLE` | `getDecisionSummary`                | Database unavailable                       |

---

## 5. Running the Test Suite

```bash
cd platform
npx tsx --test src/__tests__/sdk.test.ts
```

Tests require `DATABASE_URL` + `DIRECT_URL` in `.env` pointing to Neon PostgreSQL.

---

## 6. Configuration

| Option    | Default                       | Description                                    |
| --------- | ----------------------------- | ---------------------------------------------- |
| `apiKey`  | `process.env.SKILLOS_API_KEY` | API key for entitlement verification           |
| `baseUrl` | `https://founderskillos.xyz`  | Platform URL (override for self-hosted)        |
| `region`  | `"global"`                    | Data residency label propagated into responses |

---

## 7. Data Residency

Pass `region` to the constructor to tag all response objects with your preferred region. This is
propagated as a metadata field — actual query routing to regional DB replicas is configured at
the infrastructure level via the `DATABASE_URL` environment variable.
