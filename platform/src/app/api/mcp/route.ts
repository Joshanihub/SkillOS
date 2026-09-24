import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { checkEntitlement, recordUsage, validateApiKey, type Plan, type SkillAccessLevel } from "@/lib/entitlements";
import { createFounderKnowledgeItem, FounderKnowledgeConfigurationError } from "@/lib/founder-knowledge";
import { answerQuestion } from "@/lib/answer-service";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { inngest } from "@/lib/inngest/client";

export const dynamic = "force-dynamic";

const MCP_TOOLS = [
  // ── Skill Tools ──────────────────────────────────────────────────────────────
  {
    name: "list_skills",
    description: "List all available SkillOS skills in the registry. Filter by tier, domain, or search query.",
    inputSchema: {
      type: "object",
      properties: {
        tier: { type: "number", description: "Filter by tier: 0 (Foundational), 1 (Domain), 2 (Integration), 3 (Quality), 4 (Meta)" },
        domain: { type: "string", description: "Filter by domain keyword (e.g. 'security', 'architecture', 'fintech')" },
        search: { type: "string", description: "Search query across skill names, titles, and descriptions" },
      },
    },
  },
  {
    name: "activate_skill",
    description: "Activate a SkillOS skill. Returns the complete SDS v1.1 governance system prompt and operational constraints.",
    inputSchema: {
      type: "object",
      properties: {
        skill_name: { type: "string", description: "The canonical name or slug of the skill to activate (e.g. 'software_architect', 'security_specialist')" },
      },
      required: ["skill_name"],
    },
  },
  {
    name: "get_skill_info",
    description: "Get detailed information about a skill including metadata, tier, failure modes, and SDS compliance status.",
    inputSchema: {
      type: "object",
      properties: {
        skill_name: { type: "string", description: "The canonical name or slug of the skill" },
      },
      required: ["skill_name"],
    },
  },
  {
    name: "chain_skills",
    description: "Execute a multi-skill workflow in sequence with collaboration handoff contracts between transitions.",
    inputSchema: {
      type: "object",
      properties: {
        workflow: { type: "array", items: { type: "string" }, description: "Ordered array of skill names to chain" },
        initial_context: { type: "string", description: "The problem statement or task context passed to the first skill" },
      },
      required: ["workflow", "initial_context"],
    },
  },
  {
    name: "create_workflow",
    description: "Design an optimal multi-skill workflow for a given task, returning sequenced stages and routing rationale.",
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string", description: "Description of the goal or task to decompose into a multi-skill workflow" },
      },
      required: ["task"],
    },
  },
  {
    name: "get_skill_routing",
    description: "Route a user request to the single best-matching skill based on domain keywords and complexity.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "The user prompt or task to route" },
      },
      required: ["query"],
    },
  },
  // ── Connector Tools ───────────────────────────────────────────────────────────
  {
    name: "list_connectors",
    description: "List all available external tool connectors (GitHub, PostgreSQL, Supabase, Neon, Stripe, M-Pesa, Slack, Resend).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "test_connector",
    description: "Test connectivity to a SkillOS tool connector. Verifies credentials and reports status.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "The connector slug to test (e.g. 'postgresql', 'github', 'mpesa')" },
      },
      required: ["slug"],
    },
  },
  {
    name: "connector_status",
    description: "List the authenticated user's connector credential state. Reports stored, revoked, and last-verified status; it does not claim a fresh provider health check.",
    inputSchema: { type: "object", properties: {} },
  },
  // ── Workflow Tools ────────────────────────────────────────────────────────────
  {
    name: "workflow_list",
    description: "List all automated workflows defined in the platform — name, trigger type, status, and last run.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", description: "Filter by status: 'active', 'paused', 'draft'" },
      },
    },
  },
  {
    name: "workflow_trigger",
    description: "Queue an owned ready workflow for durable execution. Approval-required workflows are recorded as awaiting approval; no external action occurs until separately approved.",
    inputSchema: {
      type: "object",
      properties: {
        workflow_id: { type: "string", description: "The owned workflow database ID to trigger" },
        payload: { type: "object", description: "Optional JSON payload to pass as trigger context" },
      },
      required: ["workflow_id"],
    },
  },
  // ── Knowledge Tools ───────────────────────────────────────────────────────────
  {
    name: "knowledge_query",
    description: "Run a semantic query against the SkillOS knowledge store. Returns grounded answers with source attribution.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Natural language question or search query" },
        limit: { type: "number", description: "Max number of results to return (default 5)" },
      },
      required: ["query"],
    },
  },
  {
    name: "knowledge_add",
    description: "Add a URL or text document to the knowledge store for indexing and RAG retrieval.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Public URL to crawl and index (e.g. documentation page, article)" },
        title: { type: "string", description: "Human-readable title for the document" },
        tags: { type: "array", items: { type: "string" }, description: "Tags for categorisation" },
      },
      required: ["url"],
    },
  },
  {
    name: "knowledge_share",
    description: "Add a URL, video URL, or text snippet to your private founder knowledge feed. Public sharing requires a separate review process.",
    inputSchema: {
      type: "object",
      properties: {
        source_type: { type: "string", enum: ["url", "video", "text"], description: "The type of share" },
        source_url: { type: "string", description: "Public URL for url or video shares" },
        text: { type: "string", description: "Content for text shares" },
        topics: { type: "array", items: { type: "string" }, description: "Optional topic labels" },
        linked_skills: { type: "array", items: { type: "string" }, description: "Optional canonical skill names" },
        visibility: { type: "string", enum: ["personal", "skill-enrichment", "public"], description: "Defaults to personal; public still requires review before publication" },
      },
      required: ["source_type"],
    },
  },
  // ── Research & Answer Tools ───────────────────────────────────────────────────
  {
    name: "research_query",
    description: "Retrieve an evidence-backed research brief from Answer Studio. Returns only sourced, extractive claims and citations; it does not fabricate a model synthesis.",
    inputSchema: {
      type: "object",
      properties: {
        question: { type: "string", description: "The research question or hypothesis to investigate" },
      },
      required: ["question"],
    },
  },
  // ── Team & Org Tools ──────────────────────────────────────────────────────────
  {
    name: "org_members",
    description: "List members of the current organisation workspace including their roles and join dates.",
    inputSchema: {
      type: "object",
      properties: {
        org_id: { type: "string", description: "Organisation ID (optional — defaults to primary org for the API key)" },
      },
    },
  },
  // ── Governance & Audit Tools ──────────────────────────────────────────────────
  {
    name: "decision_log",
    description: "Fetch recent architectural decision records (ADRs) from the platform. Useful for understanding past choices.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Max records to return (default 10)" },
        status: { type: "string", description: "Filter by status: 'accepted', 'superseded', 'proposed'" },
      },
    },
  },
  {
    name: "audit_log",
    description: "Read the admin audit trail — who did what, when, and to which resource.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Max records to return (default 10)" },
        action_filter: { type: "string", description: "Filter by action prefix (e.g. 'contribution.', 'skill.')" },
      },
    },
  },
  // ── Marketplace ───────────────────────────────────────────────────────────────
  {
    name: "marketplace_search",
    description: "Search the SkillOS marketplace for publishable community skills and templates.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query" },
        domain: { type: "string", description: "Domain filter (e.g. 'fintech', 'devops')" },
      },
      required: ["query"],
    },
  },
  // ── Session / Context ─────────────────────────────────────────────────────────
  {
    name: "user_context",
    description: "Return the current authenticated user's profile, plan tier, entitlements, and active organisation.",
    inputSchema: { type: "object", properties: {} },
  },
  // ── Crawl, Share & Publish Tools ──────────────────────────────────────────
  {
    name: "knowledge_crawl",
    description: "Deep crawl a documentation site or web domain to extract structured knowledge records into SkillOS with authority scoring.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Target root URL or documentation entrypoint" },
        max_pages: { type: "number", description: "Maximum pages to crawl (default 5, max 25)" },
        authority_score: { type: "number", description: "Source authority rating 1-100 (default 80)" },
      },
      required: ["url"],
    },
  },
  {
    name: "research_share",
    description: "Package structured research findings into a shareable dossier with evidence receipts and exportable markdown.",
    inputSchema: {
      type: "object",
      properties: {
        topic: { type: "string", description: "Research question or dossier title" },
        findings: { type: "string", description: "Synthesized conclusions and recommendations" },
        citations: { type: "array", items: { type: "string" }, description: "Source URLs or evidence receipts" },
      },
      required: ["topic", "findings"],
    },
  },
  {
    name: "skill_publish",
    description: "Publish an approved, validated contribution to the canonical registry. Admin-only.",
    inputSchema: {
      type: "object",
      properties: {
        contribution_id: { type: "string", description: "Approved contribution ID returned by skill_contribute" },
        display_name: { type: "string", description: "Human-readable skill title" },
        tier: { type: "number", description: "Skill tier 0-4" },
        domain: { type: "string", description: "Primary domain (e.g. 'cybersecurity', 'fintech')" },
        version: { type: "string", description: "Semver string (default '1.0.0')" },
      },
      required: ["contribution_id", "display_name", "tier", "domain"],
    },
  },
  {
    name: "skill_validate",
    description: "Validate a skill definition against the 13 required SDS components. This does not publish or store the artifact.",
    inputSchema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Full skill markdown or YAML artifact" },
      },
      required: ["content"],
    },
  },
  {
    name: "skill_contribute",
    description: "Submit an SDS-valid skill artifact for human review. Publication requires a separate administrator approval and skill_publish call.",
    inputSchema: {
      type: "object",
      properties: {
        skill_name: { type: "string", description: "Canonical snake_case skill identifier" },
        description: { type: "string", description: "Short explanation of the contribution" },
        content: { type: "string", description: "Full SDS-valid skill artifact" },
      },
      required: ["skill_name", "description", "content"],
    },
  },
];

const SDS_COMPONENTS = [
  "identity", "purpose", "behavioral_contract", "inputs", "outputs",
  "knowledge_scope", "failure_modes", "quality_gates", "ethical_constraints",
  "safety_layer", "collaboration_contract", "validation_record", "provenance",
] as const;

const SDS_COMPONENT_PATTERNS: Record<(typeof SDS_COMPONENTS)[number], RegExp> = {
  identity: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?(?:identity|professional identity)\b/im,
  purpose: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?purpose\b/im,
  behavioral_contract: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?(?:behavioral contract|behavioural contract)\b/im,
  inputs: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?(?:inputs?|input schema)\b/im,
  outputs: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?(?:outputs?|output schema)\b/im,
  knowledge_scope: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?(?:knowledge scope|knowledge taxonomy)\b/im,
  failure_modes: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?failure modes?\b/im,
  quality_gates: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?quality gates?\b/im,
  ethical_constraints: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?ethical constraints?\b/im,
  safety_layer: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?safety layer\b/im,
  collaboration_contract: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?collaboration contract\b/im,
  validation_record: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?validation record\b/im,
  provenance: /(?:^|\n)#{1,6}\s*(?:\d+\s*[.\-—:]\s*)?provenance\b/im,
};

interface McpCaller {
  userId: string;
  role: string;
  plan: Plan;
  orgId: string | null;
  scope: string;
}

function toolError(id: unknown, code: string, message: string, status = 200): NextResponse {
  return NextResponse.json(
    { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: `${code}: ${message}` }], isError: true } },
    { status },
  );
}

function validateSdsArtifact(content: unknown) {
  if (typeof content !== "string" || content.length === 0 || content.length > 100_000) {
    return { valid: false, present: [] as string[], missing: [...SDS_COMPONENTS] };
  }
  const present = SDS_COMPONENTS.filter((component) => SDS_COMPONENT_PATTERNS[component].test(content));
  return { valid: present.length === SDS_COMPONENTS.length, present, missing: SDS_COMPONENTS.filter((component) => !present.includes(component)) };
}

async function resolveMcpCaller(request: NextRequest): Promise<McpCaller | null> {
  const headerValue = request.headers.get("authorization") ?? "";
  const rawApiKey = headerValue.replace(/^Bearer\s+/i, "").trim();
  if (rawApiKey) {
    const apiKey = await validateApiKey(rawApiKey);
    if (!apiKey.valid || !apiKey.userId) return null;
    const user = await prisma.user.findUnique({ where: { id: apiKey.userId }, select: { role: true } });
    if (!user) return null;
    return { userId: apiKey.userId, role: user.role, plan: apiKey.plan ?? "free", orgId: apiKey.orgId ?? null, scope: apiKey.scope ?? "full" };
  }

  const session = await auth();
  if (!session?.user?.id) return null;
  const [user, subscription] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } }),
    prisma.subscription.findUnique({ where: { userId: session.user.id }, select: { plan: true } }),
  ]);
  if (!user) return null;
  return {
    userId: session.user.id,
    role: user.role,
    plan: user.role === "admin" ? "enterprise" : (subscription?.plan ?? "free") as Plan,
    orgId: null,
    scope: "full",
  };
}

const AVAILABLE_CONNECTORS = [
  { slug: "github", name: "GitHub", category: "Developer Tools" },
  { slug: "postgresql", name: "PostgreSQL", category: "Database" },
  { slug: "supabase", name: "Supabase", category: "Database" },
  { slug: "neon", name: "Neon", category: "Database" },
  { slug: "slack", name: "Slack", category: "Communication" },
  { slug: "stripe", name: "Stripe", category: "Finance" },
  { slug: "mpesa", name: "M-Pesa (Daraja)", category: "Finance" },
  { slug: "resend", name: "Resend", category: "Email" },
  { slug: "google_drive", name: "Google Drive", category: "Storage" },
  { slug: "notion", name: "Notion", category: "Productivity" },
];

/** GET /api/mcp — Protocol Discovery & Gateway Health */
export async function GET() {
  const skillCount = await prisma.skill.count().catch(() => null);

  return NextResponse.json({
    status: "ok",
    service: "skillos-mcp-gateway",
    version: "3.1.0",
    protocolVersion: "2024-11-05",
    description: "SkillOS Model Context Protocol (MCP) Cloud Gateway",
    toolsCount: MCP_TOOLS.length,
    skillsCount: skillCount,
    tools: MCP_TOOLS.map(t => ({ name: t.name, description: t.description })),
    endpoints: {
      rpc: "/api/mcp",
      activate: "/api/mcp/activate",
      memory: "/api/mcp/memory",
      config: "/api/mcp/config",
      skills: "/api/skills",
    },
    transport: "stateless-json-rpc-over-http",
  });
}

/** POST /api/mcp — JSON-RPC 2.0 MCP Message Handler */
export async function POST(req: NextRequest) {
  // API keys in URLs leak through browser history, reverse proxies, and access logs.
  // Discovery methods remain public; stateful calls must use Authorization instead.
  if (req.nextUrl.searchParams.has("api_key")) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: "API keys must be sent in the Authorization header." } },
      { status: 400 },
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: Invalid JSON" } },
      { status: 400 }
    );
  }

  const { jsonrpc, id, method, params } = body || {};

  // Standard JSON-RPC check
  if (jsonrpc !== "2.0") {
    return NextResponse.json(
      { jsonrpc: "2.0", id: id ?? null, error: { code: -32600, message: "Invalid Request: jsonrpc must be '2.0'" } },
      { status: 400 }
    );
  }

  // 1. Initialize
  if (method === "initialize") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: "skillos-mcp-gateway",
          version: "3.1.0",
        },
      },
    });
  }

  // 2. Notifications (initialized)
  if (method === "notifications/initialized") {
    return new NextResponse(null, { status: 204 });
  }

  // 3. Ping
  if (method === "ping") {
    return NextResponse.json({ jsonrpc: "2.0", id, result: {} });
  }

  // 4. Tools List
  if (method === "tools/list") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: {
        tools: MCP_TOOLS,
      },
    });
  }

  // 5. Tools Call
  if (method === "tools/call") {
    const toolName = params?.name;
    const args = params?.arguments || {};

    const caller = await resolveMcpCaller(req);
    if (!caller) return toolError(id, "AUTH_REQUIRED", "A valid API key or authenticated session is required.", 401);

    const writeTools = new Set(["workflow_trigger", "knowledge_add", "knowledge_crawl", "knowledge_share", "research_share", "skill_contribute", "skill_publish"]);
    if (caller.scope === "read_only" && writeTools.has(toolName)) {
      return toolError(id, "FORBIDDEN", "This API key is read-only.", 403);
    }

    try {
      if (toolName === "list_skills") {
        const tier = args.tier !== undefined ? Number(args.tier) : undefined;
        const domain = typeof args.domain === "string" ? args.domain.toLowerCase() : undefined;
        const search = typeof args.search === "string" ? args.search.toLowerCase() : undefined;

        const skills = await prisma.skill.findMany({
          where: {
            tier: tier !== undefined ? tier : undefined,
            domain: domain ? { contains: domain, mode: "insensitive" } : undefined,
          },
          select: {
            skillName: true,
            displayName: true,
            version: true,
            tier: true,
            domain: true,
            status: true,
            accessLevel: true,
          },
          orderBy: [{ tier: "asc" }, { skillName: "asc" }],
        });

        const filtered = search
          ? skills.filter(
              s =>
                s.skillName.toLowerCase().includes(search) ||
                s.displayName.toLowerCase().includes(search) ||
                s.domain.toLowerCase().includes(search)
            )
          : skills;

        const text = [
          `# SkillOS Registry (${filtered.length} Skills Available)`,
          "",
          ...filtered.map(s => `- **${s.displayName}** (\`${s.skillName}\` v${s.version}) — Tier ${s.tier} [${s.domain}] (${s.accessLevel})`),
        ].join("\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text }],
          },
        });
      }

      if (toolName === "activate_skill") {
        const skillName = args.skill_name || args.skillName;
        if (!skillName) {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: "❌ Missing required parameter: 'skill_name'" }],
              isError: true,
            },
          });
        }

        const normalized = skillName.replace(/-/g, "_");
        const hyphenated = skillName.replace(/_/g, "-");

        const record = await prisma.skill.findFirst({
          where: {
            OR: [{ skillName }, { skillName: normalized }, { skillName: hyphenated }],
          },
        });

        if (!record) {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: `❌ Skill '${skillName}' not found in SkillOS registry.` }],
              isError: true,
            },
          });
        }

        const allowedSkillNames = caller.scope === "full" || caller.scope === "read_only"
          ? null
          : caller.scope.split(",").map((scopeEntry) => scopeEntry.trim());
        if (allowedSkillNames && !allowedSkillNames.includes(record.skillName) && !allowedSkillNames.includes(skillName)) {
          return toolError(id, "FORBIDDEN", "This skill is outside the API key's permitted scope.", 403);
        }

        const entitlement = await checkEntitlement({
          userId: caller.userId,
          plan: caller.plan,
          orgId: caller.orgId,
          role: caller.role,
          skillAccessLevel: record.accessLevel as SkillAccessLevel,
          skillName: record.skillName,
        });
        if (!entitlement.allowed) {
          return toolError(id, "FORBIDDEN", entitlement.reason === "plan_insufficient" ? "Your plan does not include this skill." : "Your activation quota has been reached.", 403);
        }

        // Return the full SDS governance context
        const responseText = [
          `# SkillOS Skill Activated: ${record.displayName} (v${record.version})`,
          `- **Tier:** ${record.tier}`,
          `- **Domain:** ${record.domain}`,
          `- **Status:** ${record.status}`,
          `- **Access Level:** ${record.accessLevel}`,
          "",
          "---",
          "",
          record.content,
        ].join("\n");

        await recordUsage({
          userId: caller.userId,
          plan: caller.plan,
          orgId: caller.orgId,
          role: caller.role,
          skillAccessLevel: record.accessLevel as SkillAccessLevel,
          skillName: record.skillName,
        });

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: responseText }],
          },
        });
      }

      if (toolName === "get_skill_info") {
        const skillName = args.skill_name || args.skillName;
        const normalized = skillName ? skillName.replace(/-/g, "_") : "";
        const hyphenated = skillName ? skillName.replace(/_/g, "-") : "";

        const record = await prisma.skill.findFirst({
          where: {
            OR: [{ skillName }, { skillName: normalized }, { skillName: hyphenated }],
          },
        });

        if (!record) {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: `❌ Skill '${skillName}' not found.` }],
              isError: true,
            },
          });
        }

        const validation = validateSdsArtifact(record.content);
        const info = [
          `# Skill Information: ${record.displayName}`,
          `- **Name:** \`${record.skillName}\``,
          `- **Version:** ${record.version}`,
          `- **Tier:** Tier ${record.tier}`,
          `- **Domain:** ${record.domain}`,
          `- **Status:** ${record.status}`,
          `- **Access Level:** ${record.accessLevel}`,
          `- **License:** ${record.license}`,
          `- **File Path:** \`${record.filePath}\``,
          `- **Vertical Tags:** ${record.verticalTags || "None"}`,
          "",
          "## SDS Compliance Status",
          validation.valid
            ? "✅ All 13 canonical SDS components are present."
            : `⚠️ Missing: ${validation.missing.join(", ")}.`,
        ].join("\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: info }],
          },
        });
      }

      if (toolName === "list_connectors") {
        const connectors = await prisma.connector.findMany({
          where: { status: { not: "deprecated" } },
          select: { name: true, slug: true, category: true, status: true, authType: true },
          orderBy: [{ category: "asc" }, { name: "asc" }],
        });
        const text = [
          "# Available SkillOS Tool Connectors",
          "",
          ...(connectors.length === 0
            ? ["No connector records are currently configured."]
            : connectors.map((connector) => `- **${connector.name}** (\`${connector.slug}\`) — ${connector.category}; ${connector.authType}; ${connector.status}`)),
        ].join("\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text }],
          },
        });
      }

      if (toolName === "test_connector") {
        return toolError(id, "CONNECTOR_TEST_UNAVAILABLE", "Live connector tests require a configured executor. No connection was attempted.", 503);
      }

      if (toolName === "chain_skills") {
        return toolError(id, "WORKER_UNAVAILABLE", "Skill chaining requires an execution worker. No skill was activated or executed.", 503);
      }

      if (toolName === "create_workflow") {
        return toolError(id, "WORKFLOW_DESIGN_UNAVAILABLE", "Automated workflow design is not configured. No workflow was created.", 503);
      }

      if (toolName === "get_skill_routing") {
        const query = (args.query || "").toLowerCase();
        let recommended = "software_architect";
        let rationale = "General technical architecture and system design task.";

        if (query.includes("security") || query.includes("auth") || query.includes("vulnerability")) {
          recommended = "security_specialist";
          rationale = "Task involves security boundaries, threat modeling, or auth verification.";
        } else if (query.includes("database") || query.includes("postgres") || query.includes("sql")) {
          recommended = "postgresql_specialist";
          rationale = "Task specifically requests relational database design or query optimization.";
        } else if (query.includes("frontend") || query.includes("ui") || query.includes("css")) {
          recommended = "frontend_specialist";
          rationale = "Task requests user interface development and interaction patterns.";
        }

        const text = [
          `# SkillOS Routing Recommendation`,
          `- **Recommended Skill:** \`${recommended}\``,
          `- **Routing method:** deterministic keyword heuristic; no measured confidence score is available.`,
          `- **Rationale:** ${rationale}`,
        ].join("\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text }],
          },
        });
      }


      // ── connector_status ────────────────────────────────────────────────────
      if (toolName === "connector_status") {
        const connectors = await prisma.connector.findMany({
          where: { status: "active" },
          select: {
            slug: true,
            name: true,
            authType: true,
            UserConnector: {
              where: { userId: caller.userId },
              select: { connectedAt: true, testedAt: true, revokedAt: true },
              take: 1,
            },
          },
          orderBy: { name: "asc" },
        });
        const inventory = connectors.map((connector) => {
          const connection = connector.UserConnector[0];
          if (!connection) {
            return { slug: connector.slug, name: connector.name, authType: connector.authType, state: "not_connected" };
          }
          if (connection.revokedAt) {
            return {
              slug: connector.slug,
              name: connector.name,
              authType: connector.authType,
              state: "credential_revoked",
              revokedAt: connection.revokedAt.toISOString(),
            };
          }
          if (!connection.testedAt) {
            return {
              slug: connector.slug,
              name: connector.name,
              authType: connector.authType,
              state: "credential_stored_unverified",
              connectedAt: connection.connectedAt.toISOString(),
            };
          }
          return {
            slug: connector.slug,
            name: connector.name,
            authType: connector.authType,
            state: "last_verified",
            connectedAt: connection.connectedAt.toISOString(),
            testedAt: connection.testedAt.toISOString(),
          };
        });
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{
              type: "text",
              text: JSON.stringify({
                status: "credential_inventory",
                caveat: "A last_verified timestamp is historical evidence only. Run the provider-specific connector test before relying on a live integration.",
                connectors: inventory,
              }, null, 2),
            }],
          },
        });
      }

      // ── workflow_list ────────────────────────────────────────────────────────
      if (toolName === "workflow_list") {
        const statusFilter = typeof args.status === "string" ? args.status : undefined;
        const workflows = await prisma.workflow.findMany({
          where: { userId: caller.userId, ...(statusFilter ? { status: statusFilter } : {}) },
          select: { id: true, name: true, status: true, triggerType: true, updatedAt: true },
          orderBy: { updatedAt: "desc" },
          take: 25,
        });
        const text = workflows.length === 0
          ? "No workflows found."
          : ["# Workflows", "", ...workflows.map(
              (w) => `- **${w.name}** (\`${w.id}\`) — Status: ${w.status} | Trigger: ${w.triggerType} | Updated: ${new Date(w.updatedAt).toLocaleDateString()}`
            )].join("\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── workflow_trigger ─────────────────────────────────────────────────────
      if (toolName === "workflow_trigger") {
        if (!isWorkflowExecutionEnabled()) {
          return toolError(id, "WORKER_UNAVAILABLE", "Workflow execution is not enabled in this environment. No run was created.", 503);
        }
        const workflowId = typeof args.workflow_id === "string" ? args.workflow_id.trim() : "";
        const input = args.payload === undefined ? {} : args.payload;
        if (!workflowId || !input || typeof input !== "object" || Array.isArray(input)) {
          return toolError(id, "INVALID_INPUT", "workflow_id is required and payload, when provided, must be an object.", 400);
        }
        let serializedInput: string;
        try {
          serializedInput = JSON.stringify(input);
        } catch {
          return toolError(id, "INVALID_INPUT", "payload must be JSON-serializable.", 400);
        }
        if (serializedInput.length > 50_000) {
          return toolError(id, "INVALID_INPUT", "payload must serialize to 50,000 characters or fewer.", 400);
        }
        const workflow = await prisma.workflow.findFirst({ where: { id: workflowId, userId: caller.userId } });
        if (!workflow) return toolError(id, "WORKFLOW_NOT_FOUND", "No workflow with that ID belongs to this caller.", 404);
        if (workflow.status !== "ready") {
          return toolError(id, "WORKFLOW_NOT_READY", "Only workflows with status 'ready' can be triggered.", 409);
        }
        const runStatus = workflow.requiresApproval ? "awaiting_approval" : "queued";
        const workflowRun = await prisma.workflowRun.create({
          data: {
            workflowId: workflow.id,
            initiatedBy: caller.userId,
            status: runStatus,
            input: serializedInput,
            events: {
              create: {
                type: runStatus === "queued" ? "queued" : "approval_requested",
                message: runStatus === "queued"
                  ? "Run queued from the authenticated MCP caller."
                  : "Run requested from the authenticated MCP caller and awaits approval.",
              },
            },
          },
        });
        if (runStatus === "awaiting_approval") {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify({ runId: workflowRun.id, status: runStatus, nextStep: "Approve this run through the workflow approval endpoint before execution." }, null, 2) }] },
          });
        }
        try {
          await inngest.send({ name: "workflow/run.queued", data: { runId: workflowRun.id } });
        } catch (error) {
          await prisma.$transaction([
            prisma.workflowRun.update({
              where: { id: workflowRun.id },
              data: { status: "failed", error: "The execution queue was unavailable; no worker received this run.", finishedAt: new Date() },
            }),
            prisma.workflowEvent.create({
              data: { runId: workflowRun.id, type: "status_changed", message: "Queue dispatch failed. No worker received this run." },
            }),
          ]).catch(() => null);
          console.error("[mcp] workflow queue dispatch failed", error instanceof Error ? error.message : "unknown");
          return toolError(id, "QUEUE_DISPATCH_FAILED", "The execution queue was unavailable. The run was marked failed; no worker received it.", 503);
        }
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify({ runId: workflowRun.id, status: "queued" }, null, 2) }] },
        });
      }

      // ── knowledge_query ──────────────────────────────────────────────────────
      if (toolName === "knowledge_query") {
        return toolError(id, "KNOWLEDGE_SCOPE_UNAVAILABLE", "Knowledge retrieval is disabled until documents have an enforceable owner or public visibility policy.", 503);
      }

      // ── knowledge_add ────────────────────────────────────────────────────────
      if (toolName === "knowledge_add") {
        return toolError(id, "KNOWLEDGE_SCOPE_UNAVAILABLE", "Knowledge ingestion is disabled until document ownership is persisted end-to-end.", 503);
      }

      if (toolName === "knowledge_share") {
        const sourceType = args.source_type;
        const visibility = args.visibility ?? "personal";
        if (!["url", "video", "text"].includes(sourceType) || !["personal", "skill-enrichment", "public"].includes(visibility)) {
          return toolError(id, "INVALID_INPUT", "source_type must be url, video, or text; visibility must be personal, skill-enrichment, or public.", 400);
        }
        const topics = Array.isArray(args.topics) ? args.topics.filter((topic: unknown): topic is string => typeof topic === "string") : [];
        const linkedSkills = Array.isArray(args.linked_skills) ? args.linked_skills.filter((skill: unknown): skill is string => typeof skill === "string") : [];
        try {
          const item = await createFounderKnowledgeItem({
            ownerId: caller.userId,
            sourceType,
            sourceUrl: typeof args.source_url === "string" ? args.source_url : undefined,
            rawContent: typeof args.text === "string" ? args.text : undefined,
            topics,
            linkedSkills,
            visibility,
          });
          return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify({ id: item.id, status: "queued", visibility: item.visibility, sourceType: item.sourceType }, null, 2) }] } });
        } catch (error) {
          if (error instanceof FounderKnowledgeConfigurationError) return toolError(id, "KNOWLEDGE_SHARE_UNAVAILABLE", error.message, 503);
          console.error("[mcp] knowledge_share failed", error);
          return toolError(id, "KNOWLEDGE_SHARE_FAILED", "The share could not be queued.", 503);
        }
      }

      // ── research_query ───────────────────────────────────────────────────────
      if (toolName === "research_query") {
        const question = typeof args.question === "string" ? args.question.trim() : "";
        if (question.length < 3 || question.length > 2_000) {
          return toolError(id, "INVALID_INPUT", "question must be between 3 and 2,000 characters.", 400);
        }
        if (!process.env.TAVILY_API_KEY) {
          return toolError(id, "RESEARCH_UNAVAILABLE", "TAVILY_API_KEY is not configured. No research request was submitted.", 503);
        }
        if (process.env.SKILLOS_DEMO_MODE === "true") {
          return toolError(id, "RESEARCH_UNAVAILABLE", "MCP research requires a live provider. Demo evidence is intentionally disabled for this tool.", 503);
        }
        try {
          const researchBrief = await answerQuestion(question);
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  status: "evidence_retrieved",
                  question: researchBrief.question,
                  confidence: researchBrief.confidence,
                  requiresCaution: researchBrief.requiresCaution,
                  summary: {
                    what: researchBrief.what,
                    why: researchBrief.why,
                    when: researchBrief.when,
                    how: researchBrief.how,
                  },
                  claims: researchBrief.claims,
                  evidence: researchBrief.evidence,
                  limitations: researchBrief.limitations,
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          console.error("[mcp] research_query failed", error instanceof Error ? error.message : "unknown");
          return toolError(id, "RESEARCH_UNAVAILABLE", "The research provider could not retrieve evidence. No research brief was generated.", 503);
        }
      }

      // ── org_members ──────────────────────────────────────────────────────────
      if (toolName === "org_members") {
        if (caller.role !== "admin") return toolError(id, "FORBIDDEN", "Organisation membership is administrator-only.", 403);
        const orgId = typeof args.org_id === "string" ? args.org_id : undefined;
        const memberships = await prisma.orgMembership.findMany({
          where: orgId ? { orgId } : undefined,
          include: {
            user: { select: { name: true, email: true, githubHandle: true } },
          },
          orderBy: { invitedAt: "desc" },
          take: 50,
        });
        const text = memberships.length === 0
          ? "No members found for this organisation."
          : ["# Organisation Members", "", ...memberships.map(
              (m) => `- **${m.user?.name ?? m.user?.email ?? "Unknown"}** (${m.user?.githubHandle ? `@${m.user.githubHandle}` : m.user?.email}) — Role: ${m.role} | Joined: ${new Date(m.invitedAt).toLocaleDateString()}`
            )].join("\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── decision_log ─────────────────────────────────────────────────────────
      if (toolName === "decision_log") {
        if (caller.role !== "admin") return toolError(id, "FORBIDDEN", "Decision records are administrator-only.", 403);
        const limit = typeof args.limit === "number" ? Math.min(args.limit, 50) : 10;
        const decisions = await prisma.decisionRecord.findMany({
          where: args.type ? { type: args.type } : undefined,
          select: { id: true, type: true, context: true, aiRecommendation: true, humanDecision: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: limit,
        });
        const text = decisions.length === 0
          ? "No decision records found."
          : ["# Architectural Decision Records", "", ...decisions.map(
              (d) => `## [${d.type}] Recommendation: ${d.aiRecommendation} | Verdict: ${d.humanDecision ?? "Pending"}\n${d.context ? d.context.slice(0, 200) + (d.context.length > 200 ? "…" : "") : "_No context_"}\n_Recorded: ${new Date(d.createdAt).toLocaleDateString()}_`
            )].join("\n\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── audit_log ────────────────────────────────────────────────────────────
      if (toolName === "audit_log") {
        if (caller.role !== "admin") return toolError(id, "FORBIDDEN", "Audit records are administrator-only.", 403);
        const limit = typeof args.limit === "number" ? Math.min(args.limit, 50) : 10;
        const filter = typeof args.action_filter === "string" ? args.action_filter : undefined;
        const entries = await prisma.adminAuditLog.findMany({
          where: filter ? { action: { startsWith: filter } } : undefined,
          select: { id: true, action: true, targetType: true, targetId: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: limit,
        });
        const text = entries.length === 0
          ? "No audit entries found."
          : ["# Admin Audit Log", "", ...entries.map(
              (e) => `- \`${e.action}\` on ${e.targetType} \`${e.targetId}\` — ${new Date(e.createdAt).toLocaleString()}`
            )].join("\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── marketplace_search ───────────────────────────────────────────────────
      if (toolName === "marketplace_search") {
        const query = args.query;
        if (!query) {
          return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "❌ Missing required parameter: 'query'" }], isError: true } });
        }
        const skills = await prisma.skill.findMany({
          where: {
            featureFlag: true,
            accessLevel: { in: ["ordinary", "premium", "enterprise_only"] },
            AND: [
              {
                OR: [
                  { displayName: { contains: query, mode: "insensitive" } },
                  { domain: { contains: query, mode: "insensitive" } },
                  { skillName: { contains: query, mode: "insensitive" } },
                ],
              },
              ...(args.domain ? [{ domain: { contains: String(args.domain), mode: "insensitive" as const } }] : []),
            ],
          },
          select: { skillName: true, displayName: true, tier: true, domain: true, version: true },
          orderBy: [{ tier: "asc" }, { skillName: "asc" }],
          take: 15,
        });
        const text = skills.length === 0
          ? `No marketplace skills matched: "${query}"`
          : ["# Marketplace Results", `Query: "${query}"`, "", ...skills.map(
              (s) => `- **${s.displayName}** (\`${s.skillName}\` v${s.version}) — Tier ${s.tier} · ${s.domain}`
            )].join("\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── user_context ─────────────────────────────────────────────────────────
      if (toolName === "user_context") {
        const text = [
          "# User Context",
          "",
          "To retrieve your full profile, entitlements, and organisation context, authenticate with your API key.",
          "This endpoint is available at `/api/entitlements` when called with `Authorization: Bearer sk-os_...`",
          "",
          "**Available context fields:** userId, email, plan, skillActivations, apiKeyCount, orgMemberships",
        ].join("\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── knowledge_crawl ──────────────────────────────────────────────────────
      if (toolName === "knowledge_crawl") {
        return toolError(id, "KNOWLEDGE_SCOPE_UNAVAILABLE", "Knowledge crawling is disabled until document ownership is persisted end-to-end.", 503);
      }

      // ── research_share ───────────────────────────────────────────────────────
      if (toolName === "research_share") {
        const topic = args.topic;
        const findings = args.findings;
        if (!topic || !findings) {
          return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "❌ Missing required parameters: 'topic' and 'findings'" }], isError: true } });
        }
        const citationsList = Array.isArray(args.citations) && args.citations.length > 0
          ? args.citations.map((c: string, i: number) => `${i + 1}. ${c}`).join("\n")
          : "No external citations attached.";

        const shareDossier = [
          `# Research Dossier: ${topic}`,
          `*Published via SkillOS Answer Studio — Verifiable Evidence Receipts*`,
          "",
          `## Executive Findings`,
          findings,
          "",
          `## Evidence & Citations`,
          citationsList,
          "",
          `---`,
          `*Platform Grounding: https://founderskillos.xyz/answers*`,
        ].join("\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: `✅ Research dossier prepared for sharing:\n\n${shareDossier}`,
              },
            ],
          },
        });
      }

      // ── skill_validate ───────────────────────────────────────────────────────
      if (toolName === "skill_validate") {
        const validation = validateSdsArtifact(args.content);
        const text = JSON.stringify({
          verdict: validation.valid ? "PASS" : "FAIL",
          score: `${validation.present.length}/13`,
          results: SDS_COMPONENTS.map((component) => ({
            component,
            status: validation.present.includes(component) ? "PRESENT" : "MISSING",
          })),
          nextStep: validation.valid
            ? "Run skill_contribute to submit this artifact for human review."
            : "Add every missing SDS component and validate again.",
        }, null, 2);
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── skill_contribute ────────────────────────────────────────────────────
      if (toolName === "skill_contribute") {
        const skillName = typeof args.skill_name === "string" ? args.skill_name.trim() : "";
        const description = typeof args.description === "string" ? args.description.trim() : "";
        const content = typeof args.content === "string" ? args.content : "";
        if (!/^[a-z][a-z0-9_]{1,62}$/.test(skillName) || description.length < 3 || description.length > 2_000) {
          return toolError(id, "INVALID_INPUT", "skill_name must be canonical snake_case and description must be 3–2000 characters.", 400);
        }
        const validation = validateSdsArtifact(content);
        if (!validation.valid) {
          return toolError(id, "SDS_VALIDATION_FAILED", `Missing required components: ${validation.missing.join(", ")}.`, 422);
        }
        const artifactSha256 = createHash("sha256").update(content, "utf8").digest("hex");
        const duplicate = await prisma.contribution.findFirst({
          where: { userId: caller.userId, artifactSha256, status: { in: ["pending", "approved"] } },
          select: { id: true, status: true },
        });
        if (duplicate) {
          return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: `Contribution ${duplicate.id} already exists with status ${duplicate.status}.` }] } });
        }
        const contribution = await prisma.contribution.create({
          data: { userId: caller.userId, type: "mcp_submission", status: "pending", skillName, description, sourceContent: content, artifactSha256 },
          select: { id: true, status: true, skillName: true, createdAt: true },
        });
        return NextResponse.json({
          jsonrpc: "2.0", id,
          result: { content: [{ type: "text", text: JSON.stringify({ contribution, nextStep: "An administrator must approve this contribution before skill_publish can publish it." }, null, 2) }] },
        });
      }

      // ── skill_publish ────────────────────────────────────────────────────────
      if (toolName === "skill_publish") {
        if (caller.role !== "admin") return toolError(id, "FORBIDDEN", "Only an administrator can publish an approved contribution.", 403);
        const contributionId = typeof args.contribution_id === "string" ? args.contribution_id : "";
        const displayName = typeof args.display_name === "string" ? args.display_name.trim() : "";
        const domain = typeof args.domain === "string" ? args.domain.trim() : "";
        const tier = Number(args.tier);
        const version = typeof args.version === "string" ? args.version.trim() : "1.0.0";
        if (!contributionId || !displayName || !domain || !Number.isInteger(tier) || tier < 0 || tier > 4 || !/^\d+\.\d+\.\d+$/.test(version)) {
          return toolError(id, "INVALID_INPUT", "An approved contribution ID, display name, domain, tier 0–4, and semver version are required.", 400);
        }
        const contribution = await prisma.contribution.findUnique({ where: { id: contributionId } });
        if (!contribution || contribution.status !== "approved" || !contribution.sourceContent) {
          return toolError(id, "CONTRIBUTION_NOT_APPROVED", "The specified contribution is not an approved publishable artifact.", 409);
        }
        const validation = validateSdsArtifact(contribution.sourceContent);
        if (!validation.valid) return toolError(id, "SDS_VALIDATION_FAILED", `Approved artifact is missing: ${validation.missing.join(", ")}.`, 422);

        const skill = await prisma.skill.upsert({
          where: { skillName: contribution.skillName },
          update: {
            displayName,
            tier,
            domain,
            content: contribution.sourceContent,
            version,
          },
          create: {
            skillName: contribution.skillName,
            displayName,
            tier,
            domain,
            content: contribution.sourceContent,
            version,
            filePath: `mcp-submissions/${contribution.skillName}/SKILL.md`,
          },
        });
        await prisma.adminAuditLog.create({
          data: { adminId: caller.userId, action: "contribution.published", targetType: "skill", targetId: skill.id, after: JSON.stringify({ contributionId, skillName: skill.skillName, version }) },
        });

        const text = [
          `# Skill Published Successfully`,
          `- **Skill Name:** \`${skill.skillName}\``,
          `- **Display Name:** ${skill.displayName}`,
          `- **Tier:** Tier ${skill.tier}`,
          `- **Domain:** ${skill.domain}`,
          `- **Version:** v${skill.version}`,
          "",
          `✅ Published to the SkillOS database registry and browse surface (/skills/${skill.skillName}).`,
        ].join("\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // Unhandled tool name
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Tool not found: '${toolName}'` },
      });
    } catch (err: any) {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        error: { code: -32000, message: `Internal error: ${err.message || String(err)}` },
      });
    }
  }

  // Unknown method
  return NextResponse.json({
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: '${method}'` },
  });
}
