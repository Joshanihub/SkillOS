import type { Metadata } from "next";
import Link from "next/link";
import { Code, ArrowLeft, ArrowRight } from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "SDK Guide — SkillOS Labs Inc",
  description:
    "SkillOSClient TypeScript SDK v1.1.0 — all 8 methods with signatures, parameters, return types, and error codes.",
};

const METHODS = [
  {
    name: "activateSkill",
    signature: "activateSkill(skillName: string): Promise<ActivatedSkill>",
    desc: "Retrieves the full SDS governance system prompt for a skill by name. Throws a typed SkillOSError with code SKILL_NOT_FOUND if the slug does not match a stable, accessible skill.",
    params: [{ name: "skillName", type: "string", desc: "The skill slug (e.g. senior-rails-engineer)" }],
    returns: "{ name, tier, vertical, systemPrompt, tools, sdsVersion }",
    throws: "SKILL_NOT_FOUND · ENTITLEMENT_REQUIRED · RATE_LIMIT_EXCEEDED",
    example: `const skill = await client.activateSkill("senior-rails-engineer");
console.log(skill.systemPrompt); // Full SDS system prompt`,
  },
  {
    name: "listSkills",
    signature: "listSkills(opts?: ListSkillsOptions): Promise<Skill[]>",
    desc: "Queries the live registry. Supports filtering by tier, domain, access level, and free-text search.",
    params: [
      { name: "opts.tier", type: "number", desc: "SDS tier filter (0–4)" },
      { name: "opts.domain", type: "string", desc: "Vertical/domain filter" },
      { name: "opts.accessLevel", type: "string", desc: "public | pro | enterprise" },
      { name: "opts.search", type: "string", desc: "Free-text search against name and description" },
    ],
    returns: "Skill[]  — { id, name, tier, vertical, status, accessLevel }",
    throws: "RATE_LIMIT_EXCEEDED",
    example: `const skills = await client.listSkills({ tier: 2, domain: "fintech" });`,
  },
  {
    name: "createWorkflow",
    signature: "createWorkflow(def: WorkflowDefinition): Promise<Workflow>",
    desc: "Persists a multi-skill workflow definition to Neon DB. Returns the created workflow with a stable ID for subsequent run calls.",
    params: [
      { name: "def.name", type: "string", desc: "Human-readable workflow name" },
      { name: "def.steps", type: "WorkflowStep[]", desc: "Ordered list of skill activations and tool calls" },
      { name: "def.requiresApproval", type: "boolean", desc: "Whether human approval is required before execution" },
    ],
    returns: "{ id, name, steps, createdAt }",
    throws: "UNAUTHORIZED · INVALID_DEFINITION",
    example: `const wf = await client.createWorkflow({
  name: "Contract Review Pipeline",
  steps: [
    { skillName: "legal-specialist", input: contractText },
    { skillName: "fintech-compliance", input: "$prev.output" },
  ],
  requiresApproval: true,
});`,
  },
  {
    name: "runWorkflow",
    signature: "runWorkflow(workflowId: string, input?: Record<string, unknown>): Promise<WorkflowRun>",
    desc: "Enqueues a WorkflowRun. Execution happens asynchronously via Inngest. Returns immediately with the run ID and status QUEUED.",
    params: [
      { name: "workflowId", type: "string", desc: "The workflow ID returned by createWorkflow" },
      { name: "input", type: "Record<string, unknown>", desc: "Optional runtime input variables" },
    ],
    returns: "{ runId, workflowId, status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED', enqueuedAt }",
    throws: "WORKFLOW_NOT_FOUND · UNAUTHORIZED · ENTITLEMENT_REQUIRED",
    example: `const run = await client.runWorkflow(wf.id, { contractText });
console.log(run.status); // "QUEUED"`,
  },
  {
    name: "getProjectMemory",
    signature: "getProjectMemory(opts: MemoryQueryOptions): Promise<MemoryRecord[]>",
    desc: "Queries the project memory layer. Supports tag matching, multi-field case-insensitive search, and native PostgreSQL array operators.",
    params: [
      { name: "opts.tag", type: "string", desc: "Single tag match (PostgreSQL array has)" },
      { name: "opts.tags", type: "string[]", desc: "Multi-tag match (hasSome)" },
      { name: "opts.search", type: "string", desc: "Full-text search across content and metadata" },
    ],
    returns: "MemoryRecord[]  — { id, content, tags, metadata, createdAt }",
    throws: "UNAUTHORIZED",
    example: `const memories = await client.getProjectMemory({ tags: ["decision", "architecture"] });`,
  },
  {
    name: "ingestKnowledge",
    signature: "ingestKnowledge(opts: IngestOptions): Promise<{ queued: true; jobId: string }>",
    desc: "Scrapes an external URL via Tavily or persists plaintext knowledge directly. Returns immediately with a job ID; actual ingestion is async (Inngest).",
    params: [
      { name: "opts.url", type: "string", desc: "URL to scrape (mutually exclusive with text)" },
      { name: "opts.text", type: "string", desc: "Raw plaintext to ingest directly" },
      { name: "opts.authorityScore", type: "number", desc: "0–100. Defaults to domain heuristic for URLs" },
      { name: "opts.ttlDays", type: "number", desc: "Document TTL in days (omit for no expiry)" },
    ],
    returns: "{ queued: true, jobId: string }",
    throws: "UNAUTHORIZED · INVALID_REQUEST",
    example: `await client.ingestKnowledge({
  url: "https://example.gov/ai-regulation-2026.pdf",
  authorityScore: 92,
  ttlDays: 90,
});`,
  },
  {
    name: "getDecisionSummary",
    signature: "getDecisionSummary(opts?: { minEvidence?: number }): Promise<DecisionSummary>",
    desc: "Computes real-time decision statistics from the Decision Ledger. Requires a minimum evidence guard of 10 records by default to avoid reporting on trivially small samples.",
    params: [
      { name: "opts.minEvidence", type: "number", desc: "Minimum record count before computing stats (default: 10)" },
    ],
    returns: "{ total, alignedWithAi, alignmentRate, avgConfidence, topSkills }",
    throws: "INSUFFICIENT_EVIDENCE · UNAUTHORIZED",
    example: `const summary = await client.getDecisionSummary();
console.log(summary.alignmentRate); // e.g. 0.87`,
  },
  {
    name: "checkEntitlement",
    signature: "checkEntitlement(skillName: string): Promise<EntitlementCheck>",
    desc: "Checks whether the authenticated user can activate the given skill under their current plan without consuming quota.",
    params: [{ name: "skillName", type: "string", desc: "Skill slug to check" }],
    returns: "{ allowed: boolean, reason?: string, quotaRemaining?: number }",
    throws: "UNAUTHORIZED",
    example: `const { allowed } = await client.checkEntitlement("fintech-compliance");
if (!allowed) redirect("/pricing");`,
  },
];

const ERROR_CODES = [
  { code: "SKILL_NOT_FOUND", status: 404, desc: "No stable skill matching the given slug" },
  { code: "ENTITLEMENT_REQUIRED", status: 403, desc: "User's plan does not include this skill" },
  { code: "RATE_LIMIT_EXCEEDED", status: 429, desc: "Daily quota exhausted — retry after reset" },
  { code: "UNAUTHORIZED", status: 401, desc: "Missing or invalid session / Bearer token" },
  { code: "INVALID_DEFINITION", status: 400, desc: "Workflow definition fails schema validation" },
  { code: "WORKFLOW_NOT_FOUND", status: 404, desc: "workflowId does not exist" },
  { code: "INVALID_REQUEST", status: 400, desc: "Required parameters missing or malformed" },
  { code: "INSUFFICIENT_EVIDENCE", status: 422, desc: "Decision ledger has fewer than minEvidence records" },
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
            SkillOS Labs Inc SDK v1.1.0
          </h1>
          <p style={{ fontSize: "var(--text-lg)", color: "var(--text-secondary)", lineHeight: 1.7, maxWidth: "52ch", marginBottom: "var(--space-6)" }}>
            TypeScript-first SDK for the SkillOS Labs Inc platform. 8 production methods,
            typed errors, and zero runtime dependencies beyond the platform API.
          </p>

          <div style={{ background: "#0F1117", borderRadius: "var(--radius-lg)", padding: "var(--space-4) var(--space-5)", marginBottom: "var(--space-5)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "#E2E8F0" }}>
            <span style={{ color: "#94A3B8" }}># Install</span>{"\n"}
            npm install SkillOS Labs Inc-cli{"\n\n"}
            <span style={{ color: "#94A3B8" }}># Import</span>{"\n"}
            {"import { SkillOSClient } from 'SkillOS Labs Inc-cli/sdk';"}{"\n\n"}
            <span style={{ color: "#94A3B8" }}># Initialize</span>{"\n"}
            {"const client = new SkillOSClient({ apiKey: process.env.SKILLOS_API_KEY });"}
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
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-6)" }}>Error Codes</h2>
            <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", marginBottom: "var(--space-6)", lineHeight: 1.65 }}>
              All SDK methods throw a typed <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>SkillOSError</code> on failure.
              The <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>code</code> field is always SCREAMING_SNAKE_CASE.
            </p>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid var(--border-default)" }}>
                  <th style={{ textAlign: "left" as const, padding: "var(--space-2) var(--space-4) var(--space-2) 0", fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" as const, color: "var(--text-tertiary)" }}>Code</th>
                  <th style={{ textAlign: "left" as const, padding: "var(--space-2) var(--space-4) var(--space-2) 0", fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" as const, color: "var(--text-tertiary)" }}>HTTP</th>
                  <th style={{ textAlign: "left" as const, padding: "var(--space-2) 0", fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" as const, color: "var(--text-tertiary)" }}>Description</th>
                </tr>
              </thead>
              <tbody>
                {ERROR_CODES.map((e) => (
                  <tr key={e.code} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                    <td style={{ padding: "var(--space-3) var(--space-4) var(--space-3) 0", verticalAlign: "top" }}>
                      <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.85em", color: "#EF4444" }}>{e.code}</code>
                    </td>
                    <td style={{ padding: "var(--space-3) var(--space-4) var(--space-3) 0", verticalAlign: "top" }}>
                      <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.85em", color: "var(--text-secondary)" }}>{e.status}</code>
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
