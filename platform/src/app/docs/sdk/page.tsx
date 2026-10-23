import type { Metadata } from "next";
import Link from "next/link";
import { Code, ArrowLeft, ArrowRight } from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "Internal SDK Reference — SkillOS Labs Inc",
  description:
    "Reference for the platform's internal server-side SkillOSClient module. No standalone npm package is published.",
};

const METHODS = [
  {
    name: "activateSkill",
    signature: "activateSkill(options: ActivateSkillOptions): Promise<SkillActivationResponse>",
    desc: "Reads and returns the SDS system prompt for a skill from the server-side registry. This internal method does not perform caller authentication or entitlement checks; allowed means the artifact loaded, not that the caller is entitled to use it.",
    params: [{ name: "options.skillName", type: "string", desc: "The skill slug to load" }],
    returns: "{ skillName, version, systemPrompt, allowed, region } — allowed reports artifact loading only",
    throws: "SKILL_NOT_FOUND · SKILL_CONTENT_MISSING",
    example: `const skill = await client.activateSkill({ skillName: "senior-rails-engineer" });
console.log(skill.systemPrompt); // Full SDS system prompt`,
  },
  {
    name: "listSkills",
    signature: "listSkills(options?: ListSkillsOptions): Promise<SkillSummary[]>",
    desc: "Queries the live registry. Supports filtering by tier, domain, access level, and free-text search.",
    params: [
      { name: "options.tier", type: "number", desc: "SDS tier filter (0–4)" },
      { name: "options.domain", type: "string", desc: "Vertical/domain filter" },
      { name: "options.accessLevel", type: "string", desc: "ordinary | premium | enterprise_only" },
      { name: "options.search", type: "string", desc: "Free-text search against display name or domain" },
    ],
    returns: "SkillSummary[] — { skillName, displayName, version, tier, domain, accessLevel, description? }",
    throws: "REGISTRY_UNAVAILABLE",
    example: `const skills = await client.listSkills({ tier: 2, domain: "fintech" });`,
  },
  {
    name: "createWorkflow",
    signature: "createWorkflow(options: CreateWorkflowOptions): Promise<WorkflowResponse>",
    desc: "Persists a draft workflow definition. Workflow execution is a separate operation.",
    params: [
      { name: "options.name", type: "string", desc: "Workflow name, at least three characters" },
      { name: "options.skills", type: "string[]", desc: "One or more skill names" },
      { name: "options.outcome", type: "string", desc: "Expected workflow outcome" },
      { name: "options.userId", type: "string", desc: "Owning user ID" },
    ],
    returns: "{ workflowId, name, status }",
    throws: "VALIDATION_ERROR · WORKFLOW_PERSIST_FAILED",
    example: `const wf = await client.createWorkflow({
  name: "Contract Review Pipeline",
  skills: ["legal-specialist", "fintech-compliance"],
  outcome: "Reviewed contract with compliance findings",
  userId: "user-cuid",
  requiresApproval: true,
});`,
  },
  {
    name: "runWorkflow",
    signature: "runWorkflow(options: RunWorkflowOptions): Promise<WorkflowRunResponse>",
    desc: "Creates an owner-scoped WorkflowRun. Approval-gated runs return as awaiting_approval and are not dispatched. Other eligible runs return queued only after Inngest accepts the event; dispatch failures return failed, the worker's current run status, or dispatch_unconfirmed.",
    params: [
      { name: "options.workflowId", type: "string", desc: "The workflow ID returned by createWorkflow" },
      { name: "options.userId", type: "string", desc: "Requesting user ID" },
      { name: "options.input", type: "Record<string, unknown>", desc: "Optional runtime input variables" },
    ],
    returns: "{ runId, workflowId, status, queuedAt }",
    throws: "EXECUTION_DISABLED · WORKFLOW_NOT_FOUND · WORKFLOW_ARCHIVED · WORKFLOW_NOT_READY · RUN_QUOTA_EXCEEDED · RUN_QUOTA_UNAVAILABLE are SkillOSError codes; database errors may propagate, and queue delivery failures are returned in status and dispatchState.",
    example: `const run = await client.runWorkflow({ workflowId: wf.workflowId, userId: "user-cuid", input: { contractText } });
if (run.status === "awaiting_approval") {
  console.log("An owner must approve this run before it can execute.");
} else if (run.status === "queued") {
  console.log("The worker queue accepted the run.");
} else {
  console.error("Run dispatch needs attention:", run.status, run.dispatchState);
}`,
  },
  {
    name: "getProjectMemory",
    signature: "getProjectMemory(userId: string, query?): Promise<Array<{ id, title, category, content, tags, isSeeded, timestamp, region }>>",
    desc: "Queries the project memory layer. Supports tag matching, multi-field case-insensitive search, and native PostgreSQL array operators.",
    params: [
      { name: "userId", type: "string", desc: "Owner whose private and globally seeded records may be returned" },
      { name: "query.tag", type: "string", desc: "Single tag match" },
      { name: "query.tags", type: "string[]", desc: "Any-of tag match; ignored when tag is set" },
      { name: "query.search", type: "string", desc: "Case-insensitive search across title, content, and tags" },
    ],
    returns: "Records owned by the user plus globally seeded records, newest first",
    throws: "Database errors propagate from Prisma",
    example: `const memories = await client.getProjectMemory("user-cuid", { tags: ["decision", "architecture"] });`,
  },
  {
    name: "ingestKnowledge",
    signature: "ingestKnowledge(options: IngestKnowledgeOptions): Promise<KnowledgeIngestResponse>",
    desc: "Queues URL ingestion through Inngest or synchronously persists plaintext knowledge.",
    params: [
      { name: "options.url", type: "string", desc: "Optional URL; when set, text is ignored" },
      { name: "options.text", type: "string", desc: "Optional raw plaintext; provide URL or text" },
      { name: "options.title", type: "string", desc: "Required document title" },
      { name: "options.authorityScore", type: "number", desc: "Optional authority score" },
      { name: "options.ttlDays", type: "number", desc: "Optional document TTL in days" },
    ],
    returns: "{ status: 'queued' | 'persisted', documentId? }",
    throws: "VALIDATION_ERROR · KNOWLEDGE_PERSIST_FAILED",
    example: `await client.ingestKnowledge({
  url: "https://example.gov/ai-regulation-2026.pdf",
  authorityScore: 92,
  ttlDays: 90,
});`,
  },
  {
    name: "getDecisionSummary",
    signature: "getDecisionSummary(): Promise<DecisionSummaryResponse>",
    desc: "Aggregates decision counts. The alignment rate remains null until at least ten evaluated decisions exist.",
    params: [],
    returns: "{ total, aligned, alignmentRate, overrideCount, inconclusiveCount }",
    throws: "DECISION_LEDGER_UNAVAILABLE",
    example: `const summary = await client.getDecisionSummary();
  console.log(summary.alignmentRate); // percentage or null until evidence threshold`,
  },
  {
    name: "checkEntitlement",
    signature: "checkEntitlement(options: CheckEntitlementOptions): Promise<EntitlementSummary>",
    desc: "Checks an explicitly supplied user, plan, and skill access level against entitlements.",
    params: [
      { name: "options.userId", type: "string", desc: "User ID" },
      { name: "options.plan", type: "Plan", desc: "Current plan" },
      { name: "options.skillAccessLevel", type: "string", desc: "ordinary | premium | enterprise_only" },
      { name: "options.skillName", type: "string", desc: "Optional skill slug" },
    ],
    returns: "{ allowed, reason?, remaining?, dailyQuota?, resetAt? }",
    throws: "ENTITLEMENT_CHECK_FAILED",
    example: `const { allowed } = await client.checkEntitlement({ userId: "user-cuid", plan: "pro", skillAccessLevel: "premium", skillName: "fintech-compliance" });
if (!allowed) redirect("/pricing");`,
  },
];

const ERROR_CODES = [
  { code: "SKILL_NOT_FOUND", desc: "The requested skill is absent from the registry artifacts" },
  { code: "SKILL_CONTENT_MISSING", desc: "The skill exists but has no loadable content" },
  { code: "REGISTRY_UNAVAILABLE", desc: "The registry database query failed" },
  { code: "VALIDATION_ERROR", desc: "Workflow or knowledge input failed validation" },
  { code: "WORKFLOW_PERSIST_FAILED", desc: "Workflow creation failed in the database" },
  { code: "WORKFLOW_NOT_FOUND", desc: "No workflow matches the requested ID" },
  { code: "KNOWLEDGE_PERSIST_FAILED", desc: "Text knowledge could not be persisted" },
  { code: "ENTITLEMENT_CHECK_FAILED", desc: "The entitlement database check failed" },
  { code: "DECISION_LEDGER_UNAVAILABLE", desc: "Decision summary query failed" },
];

export default function SdkGuidePage() {
  return (
    <div className="page-body">
      <div className="container" style={{ paddingTop: "var(--space-6)" }}>
        <Link href="/docs" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", color: "var(--text-tertiary)", textDecoration: "none" }}>
          <ArrowLeft size={14} /> Documentation
        </Link>
      </div>

      <section style={{ padding: "var(--space-14) 0 var(--space-10)", borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="container">
          <div style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" as const, color: "var(--text-tertiary)", marginBottom: "var(--space-4)" }}>SDK Reference</div>
          <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "clamp(2rem, 4.5vw, 3.25rem)", letterSpacing: "-0.02em", lineHeight: 1.1, color: "var(--text-primary)", marginBottom: "var(--space-4)" }}>
            <Code size={30} weight="duotone" style={{ color: "var(--accent)", marginRight: "var(--space-3)", verticalAlign: "middle" }} />
            Internal Platform SDK
          </h1>
          <p style={{ fontSize: "var(--text-lg)", color: "var(--text-secondary)", lineHeight: 1.7, maxWidth: "52ch", marginBottom: "var(--space-6)" }}>
            Server-side module at <code>platform/src/lib/sdk.ts</code>. It uses Prisma directly,
            is not published as an npm package, and must not be imported by browser code.
          </p>
          <p role="note" style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65, maxWidth: "72ch", marginBottom: "var(--space-5)" }}>
            This module is not authenticated by an API key. Authenticate the user and enforce route-level authorization and entitlements before calling methods that expose user or platform data. The optional region value is response metadata; it does not select a database or route network traffic.
          </p>

          <div style={{ background: "#0F1117", borderRadius: "var(--radius-lg)", padding: "var(--space-4) var(--space-5)", marginBottom: "var(--space-5)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "#E2E8F0" }}>
            <span style={{ color: "#94A3B8" }}># Internal platform server code only</span>{"\n"}
            {"import { SkillOSClient } from '@/lib/sdk';"}{"\n"}
            {"const client = new SkillOSClient({ region: \"global\" });"}
          </div>
        </div>
      </section>

      <section style={{ padding: "var(--space-14) 0 var(--space-24)" }}>
        <div className="container">
          {/* Methods */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-14)" }}>
            {METHODS.map((m) => (
              <div key={m.name} id={`method-${m.name}`} style={{ scrollMarginTop: "calc(64px + var(--space-8))" }}>
                <h2 style={{ fontFamily: "var(--font-mono)", fontSize: "clamp(1.1rem, 2.2vw, 1.4rem)", fontWeight: 700, color: "var(--accent)", marginBottom: "var(--space-3)" }}>
                  .{m.name}()
                </h2>

                <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "var(--text-secondary)", background: "var(--surface-1)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)", padding: "var(--space-3) var(--space-4)", marginBottom: "var(--space-4)", overflowX: "auto" }}>
                  {m.signature}
                </div>

                <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: "var(--space-5)" }}>{m.desc}</p>

                {m.params.length > 0 && (
                  <div style={{ marginBottom: "var(--space-4)" }}>
                    <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" as const, color: "var(--text-tertiary)", marginBottom: "var(--space-3)" }}>Parameters</p>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
                      <tbody>
                        {m.params.map((p) => (
                          <tr key={p.name} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                            <td style={{ padding: "var(--space-2) var(--space-4) var(--space-2) 0", whiteSpace: "nowrap" as const, verticalAlign: "top" }}>
                              <code style={{ fontFamily: "var(--font-mono)", color: "var(--accent)", fontSize: "0.85em" }}>{p.name}</code>
                            </td>
                            <td style={{ padding: "var(--space-2) var(--space-4) var(--space-2) 0", whiteSpace: "nowrap" as const, verticalAlign: "top" }}>
                              <code style={{ fontFamily: "var(--font-mono)", color: "#3B82F6", fontSize: "0.85em" }}>{p.type}</code>
                            </td>
                            <td style={{ padding: "var(--space-2) 0", color: "var(--text-secondary)", lineHeight: 1.6 }}>{p.desc}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)", marginBottom: "var(--space-5)" }}>
                  <div>
                    <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" as const, color: "var(--text-tertiary)", marginBottom: "var(--space-2)" }}>Returns</p>
                    <code style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "#22C55E" }}>{m.returns}</code>
                  </div>
                  <div>
                    <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" as const, color: "var(--text-tertiary)", marginBottom: "var(--space-2)" }}>Throws</p>
                    <code style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "#EF4444" }}>{m.throws}</code>
                  </div>
                </div>

                <div style={{ background: "#0F1117", borderRadius: "var(--radius-lg)", overflow: "hidden", border: "1px solid rgba(255,255,255,0.07)" }}>
                  <div style={{ display: "flex", gap: 6, padding: "10px 16px", background: "rgba(255,255,255,0.04)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                    <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FF5F57", display: "inline-block" }} />
                    <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FFBD2E", display: "inline-block" }} />
                    <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#28C840", display: "inline-block" }} />
                  </div>
                  <pre style={{ padding: "var(--space-5) var(--space-6)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "#E2E8F0", lineHeight: 1.6, margin: 0, overflowX: "auto" }}>
                    {m.example}
                  </pre>
                </div>
              </div>
            ))}
          </div>

          {/* Error codes */}
          <div style={{ marginTop: "var(--space-20)", paddingTop: "var(--space-10)", borderTop: "1px solid var(--border-subtle)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-6)" }}>Typed Error Codes</h2>
            <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", marginBottom: "var(--space-6)", lineHeight: 1.65 }}>
              These are errors wrapped by the internal SDK. Some database and Inngest failures are not wrapped and may propagate from their clients.
            </p>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid var(--border-default)" }}>
                  <th scope="col" style={{ textAlign: "left" as const, padding: "var(--space-2) var(--space-4) var(--space-2) 0", fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" as const, color: "var(--text-tertiary)" }}>Code</th>
                  <th scope="col" style={{ textAlign: "left" as const, padding: "var(--space-2) 0", fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" as const, color: "var(--text-tertiary)" }}>Description</th>
                </tr>
              </thead>
              <tbody>
                {ERROR_CODES.map((e) => (
                  <tr key={e.code} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                    <td style={{ padding: "var(--space-3) var(--space-4) var(--space-3) 0", verticalAlign: "top" }}>
                      <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.85em", color: "#EF4444" }}>{e.code}</code>
                    </td>
                    <td style={{ padding: "var(--space-3) 0", color: "var(--text-secondary)", lineHeight: 1.6 }}>{e.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Nav */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "var(--space-16)", paddingTop: "var(--space-6)", borderTop: "1px solid var(--border-subtle)" }}>
            <Link href="/docs/cli" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", fontWeight: 650, color: "var(--text-secondary)", textDecoration: "none" }}>
              <ArrowLeft size={13} /> CLI Reference
            </Link>
            <Link href="/docs/sds" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", fontWeight: 650, color: "var(--accent)", textDecoration: "none" }}>
              SDS Standard <ArrowRight size={13} weight="bold" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
