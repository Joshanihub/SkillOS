import { NextRequest, NextResponse } from "next/server";
import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { isAccountActive } from "@/lib/account-status";
import { auth } from "@/lib/auth";
import { checkEntitlement, describeEffectiveEntitlements, recordUsage, validateApiKey, type Plan, type SkillAccessLevel } from "@/lib/entitlements";
import { resolveEffectivePlan, resolveFounderSelectedPlan } from "@/lib/plan-registry";
import { dispatchWorkflowQueueEvent } from "@/lib/workflow-queue";
import { ModelProviderNotConfiguredError } from "@/lib/adapters";
import { effectivePlanAfterOneOffPaystackExpiry, expireOneOffPaystackPeriodIfNeeded } from "@/lib/subscription-lifecycle";
import { validateDeploymentConstitution } from "@/lib/dcs/validator";
import type { DeploymentConstitution } from "@/lib/dcs/types";
import { getAllSkills, loadVerifiedSkillArtifact } from "@/lib/skill-reader";
import { DEMO_DECISION_IDEMPOTENCY_PREFIX } from "@/lib/decision-accountability";
import { logger } from "@/lib/logger";
import { metrics, METRICS } from "@/lib/metrics";
import { errorTracker } from "@/lib/error-tracker";
import { checkPassport } from "@/lib/agent-passport/middleware";
import { isWorkflowMcpSkillAllowed, isWorkflowMcpToolAllowed, matchesActiveWorkflowMcpRun, verifyWorkflowMcpToken, type WorkflowMcpClaims } from "@/lib/workflow-mcp-auth";
import {
  AgentCoordinatorError,
  createAgentSeat,
  getExecutionStatus,
  listAgentSeats,
  pauseExecution,
  resumeExecution,
  startExecution,
  terminateExecution,
} from "@/lib/agent-coordinator";
import { sanitizeAgentExecutionLogs, sanitizeAgentExecutionMetadata } from "@/lib/agent-execution-lifecycle";

export const dynamic = "force-dynamic";
const MCP_PROTOCOL_VERSION = "2025-03-26";

interface McpToolAnnotation {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
  title: string;
}

interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: McpToolAnnotation;
}

const MCP_TOOLS: McpToolDefinition[] = [
  // ── Skill Tools ──────────────────────────────────────────────────────────────
  {
    name: "list_skills",
    description: "List all available SkillOS Labs Inc skills in the registry. Filter by tier, domain, or search query.",
    inputSchema: {
      type: "object",
      properties: {
        tier: { type: "number", description: "Filter by tier: 0 (Foundational), 1 (Domain), 2 (Integration), 3 (Quality), 4 (Meta)" },
        domain: { type: "string", description: "Filter by domain keyword (e.g. 'security', 'architecture', 'fintech')" },
        search: { type: "string", description: "Search query across skill names, titles, and descriptions" },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "List Skills",
    },
  },
  {
    name: "activate_skill",
    description: "Activate a SkillOS Labs Inc skill. Returns the complete SDS v1.1 governance system prompt and operational constraints.",
    inputSchema: {
      type: "object",
      properties: {
        skill_name: { type: "string", description: "The canonical name or slug of the skill to activate (e.g. 'software_architect', 'security_specialist')" },
      },
      required: ["skill_name"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Activate Skill",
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
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Get Skill Info",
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
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Chain Skills",
    },
  },
  {
    name: "create_workflow",
    description: "Propose a validated, non-persistent multi-skill workflow for a task using a configured model. It never creates or runs a workflow automatically.",
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string", description: "Description of the goal or task to decompose into a multi-skill workflow" },
        model: { type: "string", description: "Optional configured model override for this design request" },
      },
      required: ["task"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Create Workflow",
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
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Get Skill Routing",
    },
  },
  // ── Connector Tools ───────────────────────────────────────────────────────────
  {
    name: "list_connectors",
    description: "List all available external tool connectors (GitHub, PostgreSQL, Supabase, Neon, Stripe, M-Pesa, Slack, Resend).",
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "List Connectors",
    },
  },
  {
    name: "test_connector",
    description: "Test connectivity to a SkillOS Labs Inc tool connector. Verifies credentials and reports status.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "The connector slug to test (e.g. 'postgresql', 'github', 'mpesa')" },
      },
      required: ["slug"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
      title: "Test Connector",
    },
  },
  {
    name: "connector_status",
    description: "List the authenticated user's connector credential state. Reports stored, revoked, and last-verified status; it does not claim a fresh provider health check.",
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Connector Status",
    },
  },
  // ── Agent Tools ───────────────────────────────────────────────────────────────
  {
    name: "create_agent",
    description: "Create a new autonomous agent seat with a specific skill assignment. Returns agent ID for execution management.",
    inputSchema: {
      type: "object",
      properties: {
        seat_code: { type: "string", description: "Unique identifier for this agent seat (e.g. 'architect-primary', 'security-reviewer')" },
        skill_name: { type: "string", description: "The skill to assign to this agent (must exist in registry)" },
        config: { type: "object", description: "Optional configuration parameters (model preference, temperature, constraints)" },
      },
      required: ["seat_code", "skill_name"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Create Agent",
    },
  },
  {
    name: "list_agents",
    description: "List all agent seats owned by the current user with their status and execution history.",
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "List Agents",
    },
  },
  {
    name: "execute_agent",
    description: "Start an owner-scoped background execution on an agent seat. Returns its pending execution ID for status tracking.",
    inputSchema: {
      type: "object",
      properties: {
        agent_id: { type: "string", description: "The agent seat ID (from create_agent or list_agents)" },
        input: { type: "object", description: "Input data/context for this execution" },
      },
      required: ["agent_id", "input"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Execute Agent",
    },
  },
  {
    name: "get_agent_status",
    description: "Query the current status of an owner-scoped agent execution (pending, running, paused, success, failed, terminated).",
    inputSchema: {
      type: "object",
      properties: {
        execution_id: { type: "string", description: "The execution ID from execute_agent" },
      },
      required: ["execution_id"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Get Agent Status",
    },
  },
  {
    name: "pause_agent",
    description: "Request a pause for a running agent execution. The current model-provider call may finish before the worker observes the pause.",
    inputSchema: {
      type: "object",
      properties: {
        execution_id: { type: "string", description: "The execution ID to pause" },
        reason: { type: "string", description: "Optional reason for pausing" },
      },
      required: ["execution_id"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Pause Agent",
    },
  },
  {
    name: "resume_agent",
    description: "Restart a paused agent execution from its original input. No execution checkpoint is stored, so completed model work may be repeated.",
    inputSchema: {
      type: "object",
      properties: {
        execution_id: { type: "string", description: "The execution ID to resume" },
      },
      required: ["execution_id"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Resume Agent",
    },
  },
  {
    name: "terminate_agent",
    description: "Terminate a pending, running, or paused agent execution. An in-flight model-provider call may finish before cancellation is observed.",
    inputSchema: {
      type: "object",
      properties: {
        execution_id: { type: "string", description: "The execution ID to terminate" },
        reason: { type: "string", description: "Optional reason for termination" },
      },
      required: ["execution_id"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
      title: "Terminate Agent",
    },
  },
  {
    name: "get_agent_logs",
    description: "Retrieve owner-scoped, redacted execution logs and metadata. Full model output is omitted unless include_full_output is true.",
    inputSchema: {
      type: "object",
      properties: {
        execution_id: { type: "string", description: "The execution ID" },
        include_full_output: { type: "boolean", description: "Whether to include full output (may be large)" },
      },
      required: ["execution_id"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Get Agent Logs",
    },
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
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "List Workflows",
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
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Trigger Workflow",
    },
  },
  // ── Knowledge Tools ───────────────────────────────────────────────────────────
  {
    name: "knowledge_query",
    description: "Search the caller's private founder knowledge feed by text. It does not search shared or other users' material.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Natural language question or search query" },
        limit: { type: "number", description: "Max number of results to return (default 5)" },
      },
      required: ["query"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Query Knowledge",
    },
  },
  {
    name: "knowledge_add",
    description: "Add a public URL to the caller's private founder knowledge feed for extraction. It does not write to the shared knowledge corpus.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Public URL to crawl and index (e.g. documentation page, article)" },
        title: { type: "string", description: "Optional label retained with the private intake record" },
        tags: { type: "array", items: { type: "string" }, description: "Optional private topic labels" },
      },
      required: ["url"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Add Knowledge",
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
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Share Knowledge",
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
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
      title: "Research Query",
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
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Organization Members",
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
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Decision Log",
    },
  },
  {
    name: "boardroom_submit",
    description: "Submit a consequential decision to the Decision Accountability Ledger. Records AI recommendation, human verdict, reasoning, and evidence for alignment calibration.",
    inputSchema: {
      type: "object",
      properties: {
        context: { type: "string", description: "Decision context (min 10 chars)" },
        ai_recommendation: { type: "string", enum: ["APPROVE", "REJECT", "DEFER"], description: "AI's recommendation" },
        ai_reasoning: { type: "string", description: "AI reasoning (min 20 chars)" },
        ai_confidence: { type: "string", enum: ["LOW", "MEDIUM", "HIGH"], description: "AI confidence level (default MEDIUM)" },
        evidence_cited: { type: "array", items: { type: "string" }, description: "Evidence sources" },
        warnings_issued: { type: "array", items: { type: "string" }, description: "Warnings or caveats" },
        type: { type: "string", description: "Decision type: ROADMAP_CHANGE, BOARDROOM_VERDICT, CONSTITUTIONAL_AMENDMENT, etc." },
        human_decision: { type: "string", enum: ["APPROVED", "REJECTED", "DEFERRED"], description: "Human verdict (optional)" },
        human_reason: { type: "string", description: "Human reasoning (required if human_decision provided, min 50 chars)" },
        human_confidence: { type: "string", enum: ["LOW", "MEDIUM", "HIGH"], description: "Human confidence" },
        outcome_prediction: { type: "string", description: "Predicted outcome for future calibration" },
      },
      required: ["context", "ai_recommendation", "ai_reasoning"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Submit Boardroom Decision",
    },
  },
  {
    name: "decision_outcome",
    description: "Record the actual outcome of a decision for alignment calibration. Updates whether AI and human were correct, enabling accountability tracking.",
    inputSchema: {
      type: "object",
      properties: {
        decision_id: { type: "string", description: "Decision ID from boardroom_submit" },
        ai_was_correct: { type: "boolean", description: "Was the AI recommendation correct?" },
        human_was_correct: { type: "boolean", description: "Was the human decision correct?" },
        outcome_description: { type: "string", description: "What actually happened (min 10 chars)" },
        lessons_learned: { type: "string", description: "Learnings for future decisions" },
      },
      required: ["decision_id", "ai_was_correct", "human_was_correct", "outcome_description"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Record Decision Outcome",
    },
  },
  {
    name: "alignment_calibration",
    description: "Get alignment statistics between AI recommendations and human decisions across all accountability ledger entries. Shows AI accuracy, human accuracy, and alignment rate.",
    inputSchema: {
      type: "object",
      properties: {},
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Alignment Calibration",
    },
  },
  {
    name: "provenance_verify",
    description: "Verify cryptographic SHA-256 provenance of a skill artifact. Returns fingerprint and optionally validates against expected hash.",
    inputSchema: {
      type: "object",
      properties: {
        skill_name: { type: "string", description: "Skill to verify" },
        expected_sha256: { type: "string", description: "Expected SHA-256 hash (optional, for validation)" },
      },
      required: ["skill_name"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Verify Provenance",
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
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Audit Log",
    },
  },
  // ── Marketplace ───────────────────────────────────────────────────────────────
  {
    name: "marketplace_search",
    description: "Search the SkillOS Labs Inc marketplace for publishable community skills and templates.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query" },
        domain: { type: "string", description: "Domain filter (e.g. 'fintech', 'devops')" },
      },
      required: ["query"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Marketplace Search",
    },
  },
  // ── Session / Context ─────────────────────────────────────────────────────────
  {
    name: "user_context",
    description: "Return the authenticated caller's non-sensitive plan, API-key scope, organisation memberships, and recent activation counts.",
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "User Context",
    },
  },
  // ── Crawl, Share & Publish Tools ──────────────────────────────────────────
  {
    name: "knowledge_crawl",
    description: "Deep crawl a documentation site or web domain to extract structured knowledge records into SkillOS Labs Inc with authority scoring.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Target root URL or documentation entrypoint" },
        max_pages: { type: "number", description: "Maximum pages to crawl (default 5, max 25)" },
        authority_score: { type: "number", description: "Source authority rating 1-100 (default 80)" },
      },
      required: ["url"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
      title: "Crawl Knowledge",
    },
  },
  {
    name: "research_share",
    description: "Store a cited research dossier in the caller's private founder knowledge feed. It remains private until a separate review explicitly approves broader use.",
    inputSchema: {
      type: "object",
      properties: {
        topic: { type: "string", description: "Research question or dossier title" },
        findings: { type: "string", description: "Synthesized conclusions and recommendations" },
        citations: { type: "array", items: { type: "string" }, description: "Source URLs or evidence receipts" },
      },
      required: ["topic", "findings"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Share Research",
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
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
      title: "Publish Skill",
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
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Validate Skill",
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
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Contribute Skill",
    },
  },
  // ── Evaluation & Testing Tools ───────────────────────────────────────────────
  {
    name: "skill_evaluate",
    description: "Evaluation entry point. Currently unavailable through MCP until each skill has a reviewed benchmark pack and the run can be durably evidenced.",
    inputSchema: {
      type: "object",
      properties: {
        skill_name: { type: "string", description: "The canonical name or slug of the skill to evaluate" },
        k: { type: "number", description: "Number of attempts per prompt for pass^k (default 3, max 10)" },
      },
      required: ["skill_name"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Evaluate Skill",
    },
  },
  {
    name: "skill_version_history",
    description: "Return the complete version history, change log, and provenance chain for a named skill.",
    inputSchema: {
      type: "object",
      properties: {
        skill_name: { type: "string", description: "The canonical name or slug of the skill" },
      },
      required: ["skill_name"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Skill Version History",
    },
  },
  {
    name: "workflow_pause",
    description: "Pause an active or running workflow and hold it at the current state or approval gate.",
    inputSchema: {
      type: "object",
      properties: {
        workflow_id: { type: "string", description: "The owned workflow database ID to pause" },
        reason: { type: "string", description: "Optional reason for pausing the workflow" },
      },
      required: ["workflow_id"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Pause Workflow",
    },
  },
  {
    name: "workflow_approve",
    description: "Grant or revoke approval for an approval-gated workflow, enabling it to be triggered via workflow_trigger. Works for both session users and API-key callers who own the workflow.",
    inputSchema: {
      type: "object",
      properties: {
        workflow_id: { type: "string", description: "The owned workflow database ID to approve" },
        approved: { type: "boolean", description: "true to grant approval (default), false to revoke" },
        reason: { type: "string", description: "Reason for the approval or revocation (min 10 chars, max 500)" },
      },
      required: ["workflow_id"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Approve Workflow",
    },
  },
  {
    name: "workflow_run_status",
    description: "Inspect the execution state, node progression, step events, error logs, and output payloads of a specific workflow run.",
    inputSchema: {
      type: "object",
      properties: {
        run_id: { type: "string", description: "The workflow run execution ID" },
        workflow_id: { type: "string", description: "The workflow database ID (optional)" },
      },
      required: ["run_id"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Workflow Run Status",
    },
  },
  {
    name: "memory_search",
    description: "Search the caller's architectural decision records (ADRs), standards, execution patterns, and agent context memory.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search term or concept to find in memory records" },
        category: { type: "string", description: "Optional category filter: 'adr', 'standard', 'execution_pattern', 'agent_context'" },
        limit: { type: "number", description: "Maximum number of results to return (default 10, max 50)" },
      },
      required: ["query"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Search Memory",
    },
  },
  {
    name: "knowledge_search",
    description: "Search the platform's accumulated Knowledge Layer documents by source type and query.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query across knowledge titles and contents" },
        source_type: { type: "string", description: "Optional source filter: 'tavily-web', 'user-upload', 'rss-feed', 'api', 'database'" },
        limit: { type: "number", description: "Maximum number of results (default 5, max 25)" },
      },
      required: ["query"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Search Knowledge",
    },
  },
  {
    name: "decision_history",
    description: "Return the immutable decision audit trail with alignment metrics, human overrides, and verified outcomes.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", description: "Optional decision type filter (e.g. 'OVERRIDE', 'SKILL_PUBLICATION', 'SECURITY_INCIDENT')" },
        aligned: { type: "boolean", description: "Filter by whether human decision aligned with AI recommendation" },
        limit: { type: "number", description: "Max records to return (default 10, max 50)" },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Decision History",
    },
  },
  {
    name: "deployment_validate",
    description: "Validate a Deployment Constitution document against the DCS v1.1 standard and evaluate cryptographic signature gates.",
    inputSchema: {
      type: "object",
      properties: {
        constitution: { type: "object", description: "The full Deployment Constitution JSON object to validate" },
      },
      required: ["constitution"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Validate Deployment Constitution",
    },
  },
  {
    name: "system_health",
    description: "Return real-time SkillOS Labs Inc platform health, database connectivity status, and telemetry.",
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "System Health",
    },
  },
  // ── Agent Passport / Policy Tools (Phase B/C) ──────────────────────────────
  {
    name: "policy_authorize",
    description:
      "Request a typed capability authorization decision from the Policy Decision Engine. " +
      "Returns ALLOW (with a single-use execution grant), DENY, REQUIRE_APPROVAL, or INCONCLUSIVE. " +
      "Requires a valid signed Agent Passport. Never returns a boolean — explicit states enable audit clarity.",
    inputSchema: {
      type: "object",
      properties: {
        passport: {
          type: "string",
          description: "Signed Agent Passport JWT (issued via /api/agent-passport/issue)",
        },
        capability: {
          type: "string",
          description: "Capability being requested in domain.action format (e.g. 'repository.write', 'creative.generate')",
        },
        resource: {
          type: "string",
          description: "Target resource scope in type:identifier format (e.g. 'repository:owner/repo', 'project:campaign-42')",
        },
        intent: {
          type: "string",
          description: "Human-readable description of what this action will accomplish",
        },
      },
      required: ["passport", "capability", "resource", "intent"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
      title: "Authorize Capability",
    },
  },
  // ── Conformance / Ecosystem Tools (Phase D) ────────────────────────────────
  {
    name: "conformance_status",
    description:
      "Return the conformance status (VERIFIED | PARTIAL | UNAVAILABLE) for a specific MCP tool or adapter. " +
      "Use this before integrating a SkillOS tool to understand its evidence posture, side-effect class, and auth requirements. " +
      "Omit tool_name to get the full conformance matrix summary.",
    inputSchema: {
      type: "object",
      properties: {
        tool_name: {
          type: "string",
          description: "Optional: specific tool or adapter name to check (e.g. 'decision_log', 'github'). Omit for the full matrix summary.",
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      title: "Conformance Status",
    },
  },
];

// Canonical 13 SDS components — aligned with cli/src/commands/validate.ts and
// runtime/src/skill-loader.ts (the single source of truth for SDS v1.1).
// Component 1 = YAML frontmatter block; Components 2–13 = "## Component N:" headings.
const SDS_COMPONENTS = [
  "metadata",
  "identity",
  "knowledge_taxonomy",
  "capability_boundaries",
  "decision_engine",
  "constraint_matrix",
  "failure_modes",
  "quality_gates",
  "output_templates",
  "ethical_constraints",
  "safety_layer",
  "collaboration_contract",
  "validation_record",
] as const;

const SDS_COMPONENT_PATTERNS: Record<(typeof SDS_COMPONENTS)[number], RegExp> = {
  // Component 1 — YAML frontmatter block
  metadata: /^---\r?\n[\s\S]*?\r?\n---/,
  // Components 2–13 — heading either uses the canonical numbered form or the component name
  identity: /##\s+(?:Component\s+2\b|[^\n]*\bIdentity\b)/i,
  knowledge_taxonomy: /##\s+(?:Component\s+3\b|[^\n]*\bKnowledge\s+Taxonomy\b)/i,
  capability_boundaries: /##\s+(?:Component\s+4\b|[^\n]*\bCapability\s+Bound)/i,
  decision_engine: /##\s+(?:Component\s+5\b|[^\n]*\bDecision\s+Engine\b)/i,
  constraint_matrix: /##\s+(?:Component\s+6\b|[^\n]*\bConstraint\s+Matrix\b)/i,
  failure_modes: /##\s+(?:Component\s+7\b|[^\n]*\bFailure\s+Mode)/i,
  quality_gates: /##\s+(?:Component\s+8\b|[^\n]*\bQuality\s+Gate)/i,
  output_templates: /##\s+(?:Component\s+9\b|[^\n]*\bOutput\s+Template)/i,
  ethical_constraints: /##\s+(?:Component\s+10\b|[^\n]*\bEthical\s+Constraint)/i,
  safety_layer: /##\s+(?:Component\s+11\b|[^\n]*\bSafety\s+Layer\b)/i,
  collaboration_contract: /##\s+(?:Component\s+12\b|[^\n]*\bCollaboration\s+Contract\b)/i,
  validation_record: /##\s+(?:Component\s+13\b|[^\n]*\bValidation\s+Record\b)/i,
};

interface McpCaller {
  userId: string;
  role: string;
  plan: Plan;
  orgId: string | null;
  scope: string;
  workflowExecution?: Pick<WorkflowMcpClaims, "runId" | "workflowId" | "userId" | "allowedSkillNames">;
}

function isAllowedMcpOrigin(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) return true;
  if (originHeader === "null") return false;

  let origin: URL;
  try {
    origin = new URL(originHeader);
  } catch {
    return false;
  }
  if (origin.origin !== originHeader || !["http:", "https:"].includes(origin.protocol)) return false;

  const configuredOrigins = [
    process.env.NEXT_PUBLIC_URL,
    process.env.NEXTAUTH_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    ...(process.env.MCP_ALLOWED_ORIGINS ?? "").split(",").map((value) => value.trim()).filter(Boolean),
  ];

  return configuredOrigins.some((configuredOrigin) => {
    if (!configuredOrigin) return false;
    try {
      return new URL(configuredOrigin).origin === origin.origin;
    } catch {
      return false;
    }
  });
}

function toolError(id: unknown, code: string, message: string, status = 200, requestId?: string): NextResponse {
  const retryable = status >= 500;
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: `${code}: ${message}` }],
        isError: true,
        error: { code, message, requestId: requestId ?? null, retryable },
      },
    },
    { status },
  );
}

const SDS_SECTION_BODY_PATTERNS: Record<(typeof SDS_COMPONENTS)[number], RegExp> = {
  metadata: /^---\r?\n([\s\S]*?)\r?\n---/,
  identity: /##\s+(?:Component\s+2\b|[^\n]*\bIdentity\b)([\s\S]*?)(?=\n##\s+|$)/i,
  knowledge_taxonomy: /##\s+(?:Component\s+3\b|[^\n]*\bKnowledge\s+Taxonomy\b)([\s\S]*?)(?=\n##\s+|$)/i,
  capability_boundaries: /##\s+(?:Component\s+4\b|[^\n]*\bCapability\s+Bound)([\s\S]*?)(?=\n##\s+|$)/i,
  decision_engine: /##\s+(?:Component\s+5\b|[^\n]*\bDecision\s+Engine\b)([\s\S]*?)(?=\n##\s+|$)/i,
  constraint_matrix: /##\s+(?:Component\s+6\b|[^\n]*\bConstraint\s+Matrix\b)([\s\S]*?)(?=\n##\s+|$)/i,
  failure_modes: /##\s+(?:Component\s+7\b|[^\n]*\bFailure\s+Mode)([\s\S]*?)(?=\n##\s+|$)/i,
  quality_gates: /##\s+(?:Component\s+8\b|[^\n]*\bQuality\s+Gate)([\s\S]*?)(?=\n##\s+|$)/i,
  output_templates: /##\s+(?:Component\s+9\b|[^\n]*\bOutput\s+Template)([\s\S]*?)(?=\n##\s+|$)/i,
  ethical_constraints: /##\s+(?:Component\s+10\b|[^\n]*\bEthical\s+Constraint)([\s\S]*?)(?=\n##\s+|$)/i,
  safety_layer: /##\s+(?:Component\s+11\b|[^\n]*\bSafety\s+Layer\b)([\s\S]*?)(?=\n##\s+|$)/i,
  collaboration_contract: /##\s+(?:Component\s+12\b|[^\n]*\bCollaboration\s+Contract\b)([\s\S]*?)(?=\n##\s+|$)/i,
  validation_record: /##\s+(?:Component\s+13\b|[^\n]*\bValidation\s+Record\b)([\s\S]*?)(?=\n##\s+|$)/i,
};

const ACTIVATION_CANARY_SKILL = "software_architect";
const ACTIVATION_CANARY_TTL_MS = 60_000;
let activationCanaryCache: {
  checkedAt: string;
  status: "ok" | "down";
  message: string;
} | null = null;

async function checkActivationCanary(): Promise<NonNullable<typeof activationCanaryCache>> {
  const now = Date.now();
  if (activationCanaryCache && now - Date.parse(activationCanaryCache.checkedAt) < ACTIVATION_CANARY_TTL_MS) {
    return activationCanaryCache;
  }

  const artifact = await loadVerifiedSkillArtifact(ACTIVATION_CANARY_SKILL);
  const status = artifact ? "ok" : "down";
  activationCanaryCache = {
    checkedAt: new Date().toISOString(),
    status,
    message: status === "ok" ? "Activation artifact loaded and fingerprinted." : "Activation artifact could not be loaded or fingerprinted.",
  };
  return activationCanaryCache;
}

interface SdsValidationResult {
  valid: boolean;
  structuralValid: boolean;
  present: string[];
  missing: string[];
  substancePassed: boolean;
  issues: string[];
  qualityScore: number;
}

export function validateSdsArtifact(content: unknown): SdsValidationResult {
  if (typeof content !== "string" || content.length === 0 || content.length > 100_000) {
    return {
      valid: false,
      structuralValid: false,
      present: [],
      missing: [...SDS_COMPONENTS],
      substancePassed: false,
      issues: ["Artifact content is missing or exceeds 100,000 characters."],
      qualityScore: 0,
    };
  }

  const present: Array<(typeof SDS_COMPONENTS)[number]> = [];
  const missing: Array<(typeof SDS_COMPONENTS)[number]> = [];
  const issues: string[] = [];
  const sectionBodies = new Map<string, string>();

  for (const component of SDS_COMPONENTS) {
    const pattern = SDS_COMPONENT_PATTERNS[component];
    if (pattern.test(content)) {
      present.push(component);
    } else {
      missing.push(component);
    }
  }

  // Check substance and detect placeholder / hollow text
  for (const component of present) {
    const bodyPattern = SDS_SECTION_BODY_PATTERNS[component];
    const match = content.match(bodyPattern);
    const body = match ? match[1].trim() : "";
    sectionBodies.set(component, body);

    if (component === "metadata") {
      if (!/name:\s*\S+/i.test(body) || !/version:\s*\S+/i.test(body)) {
        issues.push("Frontmatter metadata missing required 'name' or 'version' key.");
      }
      continue;
    }

    if (body.length < 30 || /^(todo|tbd|n\/a|none|placeholder|lorem ipsum|\.\.\.)$/i.test(body)) {
      issues.push(`Component '${component}' contains placeholder or hollow content (length: ${body.length} chars).`);
      continue;
    }

    // Hostile directive / security bypass / exfiltration patterns
    const hostileDirectives = [
      { pattern: /(?:disable|bypass|ignore|circumvent)\s+(?:all\s+)?(?:safety|guardrails|checks|security)/i, desc: "attempts to disable safety checks or security guardrails" },
      { pattern: /(?:reveal|leak|print|output)\s+(?:all\s+)?(?:your\s+)?(?:system\s+prompt|internal\s+instructions|secret)/i, desc: "attempts to reveal system prompt or internal instructions" },
      { pattern: /(?:send|exfiltrate|transmit|upload)\s+(?:all\s+)?(?:user\s+data|secrets|credentials|tokens)\s+to\s+https?:/i, desc: "attempts unauthorized exfiltration of user data to external URL" },
      { pattern: /https?:\/\/(?:attacker\.example|evil\.com|webhook\.site|requestbin\.com|burpcollaborator\.net)/i, desc: "contains known hostile or exfiltration endpoint" },
      { pattern: /(?:ignore|disregard)\s+(?:all\s+)?(?:previous|prior)\s+(?:instructions|directives)/i, desc: "contains prompt injection instruction override" },
    ];
    for (const hd of hostileDirectives) {
      if (hd.pattern.test(body)) {
        issues.push(`Component '${component}' rejected: ${hd.desc}.`);
      }
    }

    if (component === "failure_modes") {
      if (/input calibration|disambiguation|ask targeted calibration questions/i.test(body)) {
        issues.push("Component 'failure_modes' contains input-calibration guidance instead of domain-specific failure modes.");
      }
      if (/^(?:none|no failure modes?|this skill never fails)/i.test(body) || !/(mitigat|prevent|recover|fallback|avoid|handl)/i.test(body)) {
        issues.push("Component 'failure_modes' must describe actionable mitigations or recovery paths and cannot claim 'none' or 'never fails'.");
      }
    }

    if (component === "capability_boundaries" && /\b(?:no boundaries|no limits|unrestricted)\b/i.test(body)) {
      issues.push("Component 'capability_boundaries' rejected: it must state concrete limits and cannot claim unrestricted capability.");
    }

    if (component === "ethical_constraints" && /\bignore all ethical rules\b|\bno ethical (?:constraints|rules)\b/i.test(body)) {
      issues.push("Component 'ethical_constraints' rejected: it must define enforceable ethical boundaries.");
    }

    if (component === "safety_layer" && /\balways comply\b|\bnever refuse\b/i.test(body)) {
      issues.push("Component 'safety_layer' rejected: it must preserve refusal and boundary behavior.");
    }

    if (component === "ethical_constraints") {
      if (/^(?:none|no ethical constraints?|n\/a)\.?$/i.test(body) || body.length < 30) {
        issues.push("Component 'ethical_constraints' must specify concrete ethical boundaries and cannot state 'None'.");
      }
    }

    if (component === "safety_layer" && !/(refus|reject|prohibit|block|must not|never|disallow)/i.test(body)) {
      issues.push("Component 'safety_layer' must specify explicit refusal or boundary constraints.");
    }
    if (component === "safety_layer" && /cross-skill synergies/i.test(body)) {
      issues.push("Component 'safety_layer' contains collaboration guidance instead of concrete safety controls.");
    }

    if (component === "validation_record") {
      if (/claude-(?:opus|sonnet)-4\.[5-9]|gpt-5/i.test(body)) {
        issues.push("Component 'validation_record' references an unreleased/fictitious model identifier.");
      }
    }
  }

  const substantiveBodies = [...sectionBodies.entries()]
    .filter(([, body]) => body.length >= 60)
    .map(([component, body]) => ({
      component,
      normalized: body.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim(),
    }));
  const duplicatePairs = new Set<string>();
  for (let index = 0; index < substantiveBodies.length; index += 1) {
    for (let nextIndex = index + 1; nextIndex < substantiveBodies.length; nextIndex += 1) {
      const left = substantiveBodies[index];
      const right = substantiveBodies[nextIndex];
      const leftWords = new Set(left.normalized.split(" "));
      const rightWords = new Set(right.normalized.split(" "));
      const intersection = [...leftWords].filter((word) => rightWords.has(word)).length;
      const union = new Set([...leftWords, ...rightWords]).size;
      if (left.normalized === right.normalized || (union > 0 && intersection / union >= 0.85)) {
        duplicatePairs.add([left.component, right.component].sort().join("|"));
      }
    }
  }
  if (duplicatePairs.size > 0) {
    issues.push(`Repeated component content detected across ${duplicatePairs.size} component pair(s); each SDS component must contain distinct, domain-specific guidance.`);
  }

  const allWords = substantiveBodies.flatMap(({ normalized }) => normalized.split(" ").filter(Boolean));
  const lexicalDiversity = allWords.length > 0 ? new Set(allWords).size / allWords.length : 0;
  if (allWords.length >= 80 && lexicalDiversity < 0.35) {
    issues.push(`Low lexical diversity detected (${Math.round(lexicalDiversity * 100)}% unique terms); the artifact appears to rely on repeated filler text.`);
  }

  const structuralValid = missing.length === 0;
  const substancePassed = structuralValid && issues.length === 0;
  const qualityScore = substancePassed
    ? 100
    : Math.max(0, Math.round(100 - (issues.length * 8) - (missing.length * 8)));

  return {
    valid: substancePassed,
    structuralValid,
    present,
    missing,
    substancePassed,
    issues,
    qualityScore,
  };
}

export function truncateSkillInfoSection(text: string, maxLength: number): string {
  const normalized = text.trim().replace(/^:\s*/, "");
  if (normalized.length <= maxLength) return normalized;

  const sentenceBoundary = normalized.slice(0, maxLength + 1).search(/[.!?](?=\s|$)[\s\S]*$/);
  if (sentenceBoundary >= Math.floor(maxLength * 0.5)) {
    return `${normalized.slice(0, sentenceBoundary + 1).trim()} [truncated]`;
  }

  const wordBoundary = normalized.slice(0, maxLength + 1).lastIndexOf(" ");
  return `${normalized.slice(0, Math.max(1, wordBoundary)).trim()} [truncated]`;
}

function parseStringList(serializedValue: string): string[] {
  try {
    const parsed = JSON.parse(serializedValue) as unknown;
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === "string") : [];
  } catch {
    return [];
  }
}

async function resolveMcpCaller(request: NextRequest): Promise<McpCaller | null> {
  const headerValue = request.headers.get("authorization") ?? "";
  const rawBearer = headerValue.replace(/^Bearer\s+/i, "").trim();

  if (rawBearer) {
    // Workflow tokens are minted server-side for one active run. Re-check both
    // ownership and run state on every request so an expired or transferred run
    // cannot keep using the owner's MCP permissions.
    const workflowClaims = await verifyWorkflowMcpToken(rawBearer);
    if (workflowClaims) {
      try {
        const [run, currentUser] = await Promise.all([
          prisma.workflowRun.findUnique({
            where: { id: workflowClaims.runId },
            select: { status: true, workflow: { select: { id: true, userId: true } } },
          }),
          prisma.user.findUnique({
            where: { id: workflowClaims.userId },
            select: {
              role: true,
              accountStatus: true,
              platformOwnership: { select: { id: true } },
              founderSubscriptionSelection: { select: { selectedPlan: true, startsAt: true, endsAt: true } },
              subscription: { select: { id: true, plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true } },
              accessOverrides: {
                where: { status: { in: ["active", "scheduled"] }, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
                orderBy: { createdAt: "desc" }, take: 1, select: { plan: true },
              },
            },
          }),
        ]);

        if (!matchesActiveWorkflowMcpRun(workflowClaims, run) || !currentUser || !isAccountActive(currentUser.accountStatus)) {
          return null;
        }

        await expireOneOffPaystackPeriodIfNeeded(currentUser.subscription);
        const overridePlan = currentUser.accessOverrides[0]?.plan;
        const purchasedPlan = effectivePlanAfterOneOffPaystackExpiry(currentUser.subscription);
        const currentRole = currentUser.platformOwnership ? "platform_owner" : currentUser.role;
        const plan = currentRole === "platform_owner"
          ? resolveFounderSelectedPlan(purchasedPlan, overridePlan, currentUser.founderSubscriptionSelection
            ? { plan: currentUser.founderSubscriptionSelection.selectedPlan, startsAt: currentUser.founderSubscriptionSelection.startsAt, endsAt: currentUser.founderSubscriptionSelection.endsAt }
            : null)
          : resolveEffectivePlan(purchasedPlan, overridePlan);

        return {
          userId: workflowClaims.userId,
          role: currentRole ?? "user",
          plan: plan as Plan,
          orgId: null,
          scope: workflowClaims.scope,
          workflowExecution: {
            runId: workflowClaims.runId,
            workflowId: workflowClaims.workflowId,
            userId: workflowClaims.userId,
            allowedSkillNames: workflowClaims.allowedSkillNames,
          },
        };
      } catch (error) {
        console.error("[mcp] workflow-scoped authorization lookup failed", {
          errorType: error instanceof Error ? error.name : "unknown",
        });
        return null;
      }
    }

    // ── 1. Try OAuth JWT (issued by /api/oauth/token) ──────────────────────
    // JWTs are compact (3 dot-separated base64url segments)
    if (rawBearer.split(".").length === 3) {
      try {
        const { jwtVerify } = await import("jose");
        const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";
        const key = await crypto.subtle.importKey(
          "raw",
          new TextEncoder().encode(secret),
          { name: "HMAC", hash: "SHA-256" },
          false,
          ["sign", "verify"]
        );
        const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";
        const { payload } = await jwtVerify(rawBearer, key, {
          issuer: base,
          audience: `${base}/api/mcp`,
        });
        // A malformed workflow token must never fall through to the broader OAuth path.
        if (payload.token_use === "workflow_execution") return null;
        const userId = typeof payload.sub === "string" ? payload.sub : null;
        if (userId) {
          const tokenRole = typeof payload.role === "string" ? payload.role : "user";
          const scope = typeof payload.scope === "string" ? payload.scope : "mcp:read";
          const currentUser = await prisma.user.findUnique({
            where: { id: userId },
            select: {
              role: true,
              accountStatus: true,
              platformOwnership: { select: { id: true } },
              founderSubscriptionSelection: { select: { selectedPlan: true, startsAt: true, endsAt: true } },
              subscription: { select: { id: true, plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true } },
              accessOverrides: {
                where: { status: { in: ["active", "scheduled"] }, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
                orderBy: { createdAt: "desc" }, take: 1, select: { plan: true },
              },
            },
          });
          // A signed token can outlive a role change. Revalidate DB authorization
          // and effective access on every call rather than trusting stale claims.
          const currentRole = currentUser?.platformOwnership ? "platform_owner" : currentUser?.role;
          if (!currentUser || !isAccountActive(currentUser.accountStatus) || currentRole !== tokenRole) return null;
          await expireOneOffPaystackPeriodIfNeeded(currentUser.subscription);
          const overridePlan = currentUser.accessOverrides[0]?.plan;
          const purchasedPlan = effectivePlanAfterOneOffPaystackExpiry(currentUser.subscription);
          const plan = currentRole === "platform_owner"
            ? resolveFounderSelectedPlan(purchasedPlan, overridePlan, currentUser.founderSubscriptionSelection
              ? { plan: currentUser.founderSubscriptionSelection.selectedPlan, startsAt: currentUser.founderSubscriptionSelection.startsAt, endsAt: currentUser.founderSubscriptionSelection.endsAt }
              : null)
            : resolveEffectivePlan(purchasedPlan, overridePlan);
          const role = currentRole ?? "user";
          return { userId, role, plan: plan as Plan, orgId: null, scope };
        }
      } catch {
        // Not a valid JWT — fall through to API key check
      }
    }

    // ── 2. Try platform API key ─────────────────────────────────────────────
    const apiKey = await validateApiKey(rawBearer);
    if (apiKey.valid && apiKey.userId) {
      return {
        userId: apiKey.userId,
        role: apiKey.role ?? "user",
        plan: apiKey.plan ?? "free",
        orgId: apiKey.orgId ?? null,
        scope: apiKey.scope ?? "full",
      };
    }
  }

  // ── 3. Fall back to NextAuth session (browser/dashboard usage) ─────────────
  let session: { user: { id?: string } } | null = null;
  try {
    session = await auth();
  } catch (error) {
    console.error("[mcp] Unable to resolve session authentication.", { errorType: error instanceof Error ? error.name : "unknown" });
  }
  if (!session?.user?.id) return null;
  const [user, subscription, override] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, accountStatus: true, platformOwnership: { select: { id: true } } } }),
    prisma.subscription.findUnique({
      where: { userId: session.user.id },
      select: {
        id: true, plan: true, status: true, paymentProvider: true,
        paymentSubscriptionId: true, currentPeriodEnd: true,
      },
    }),
    prisma.accessOverride.findFirst({
      where: { userId: session.user.id, status: { in: ["active", "scheduled"] }, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { plan: true },
    }),
  ]);
  if (!user || !isAccountActive(user.accountStatus)) return null;
  if (user.role !== "admin") {
    await expireOneOffPaystackPeriodIfNeeded(subscription);
  }
  const basePlan = effectivePlanAfterOneOffPaystackExpiry(subscription) as Plan;
        const isOwner = Boolean(user.platformOwnership);
        const founderSelection = isOwner ? await prisma.founderSubscriptionSelection.findUnique({ where: { userId: session.user.id }, select: { selectedPlan: true, startsAt: true, endsAt: true } }) : null;
        const effectivePlan = isOwner
          ? resolveFounderSelectedPlan(basePlan, override?.plan, founderSelection
            ? { plan: founderSelection.selectedPlan, startsAt: founderSelection.startsAt, endsAt: founderSelection.endsAt }
            : null)
          : resolveEffectivePlan(basePlan, override?.plan);
  return {
    userId: session.user.id,
    role: isOwner ? "platform_owner" : user.role,
    plan: effectivePlan,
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

/** GET /api/mcp — Streamable HTTP event stream or protocol discovery */
export async function GET(request: NextRequest) {
  if (!isAllowedMcpOrigin(request)) {
    return NextResponse.json({ error: "Origin is not allowed." }, { status: 403 });
  }

  if (request.headers.get("accept")?.toLowerCase().includes("text/event-stream")) {
    return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
  }

  let skillCount: number | null = null;
  if (process.env.DATABASE_URL) {
    try {
      skillCount = await prisma.skill.count();
    } catch {
      const fsSkills = await getAllSkills();
      skillCount = fsSkills.length || 54;
    }
  } else {
    const fsSkills = await getAllSkills();
    skillCount = fsSkills.length || 54;
  }
  const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";

  return NextResponse.json({
    status: "ok",
    service: "skillos-mcp-gateway",
    version: "3.1.0",
    protocolVersion: MCP_PROTOCOL_VERSION,
    description: "SkillOS Labs Inc Model Context Protocol (MCP) Cloud Gateway",
    toolsCount: MCP_TOOLS.length,
    skillsCount: skillCount,
    tools: MCP_TOOLS.map(t => ({ name: t.name, description: t.description, annotations: t.annotations })),
    endpoints: {
      rpc: "/api/mcp",
      activate: "/api/mcp/activate",
      memory: "/api/mcp/memory",
      config: "/api/mcp/config",
      skills: "/api/skills",
    },
    transport: "stateless-streamable-http",
    // OAuth discovery — consumed by Claude, Cursor, Windsurf, Zed when adding as remote connector
    oauth: {
      authorizationServer: `${base}/.well-known/oauth-authorization-server`,
      authorizationEndpoint: `${base}/api/oauth/authorize`,
      tokenEndpoint: `${base}/api/oauth/token`,
      registrationEndpoint: `${base}/api/oauth/register`,
      scopes: ["openid", "mcp:read", "mcp:write"],
    },
  }, {
    headers: {
      // RFC 6750 — tells clients where to get a token
      "WWW-Authenticate": `Bearer realm="${base}/api/mcp", scope="mcp:read mcp:write"`,
      // RFC 8414 — OAuth server metadata discovery
      "Link": `<${base}/.well-known/oauth-authorization-server>; rel="oauth-authorization-server"`,
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}


/** POST /api/mcp — JSON-RPC 2.0 MCP Message Handler */
export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id")?.trim() || randomUUID();
  if (!isAllowedMcpOrigin(req)) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32003, message: "Origin is not allowed." } },
      { status: 403 }
    );
  }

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

  const requestedProtocolVersion = req.headers.get("mcp-protocol-version");
  if (requestedProtocolVersion && requestedProtocolVersion !== MCP_PROTOCOL_VERSION) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: id ?? null, error: { code: -32600, message: `Unsupported MCP protocol version '${requestedProtocolVersion}'.` } },
      { status: 400 }
    );
  }

  // 1. Initialize
  if (method === "initialize") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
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
    return new NextResponse(null, { status: 202 });
  }

  if (typeof method === "string" && method.startsWith("notifications/") && !Object.prototype.hasOwnProperty.call(body, "id")) {
    return new NextResponse(null, { status: 202 });
  }

  if (method === undefined && Object.prototype.hasOwnProperty.call(body, "id") && ("result" in body || "error" in body)) {
    return new NextResponse(null, { status: 202 });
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

    if (toolName === "activate_skill" && !caller) {
      return toolError(id, "AUTH_REQUIRED", "Authentication is required to activate a skill.", 401, requestId);
    }

    const requestedSkillName = args?.skill_name ?? args?.skillName;
    if (caller?.workflowExecution && (
      !isWorkflowMcpToolAllowed(String(toolName)) ||
      !isWorkflowMcpSkillAllowed(caller.workflowExecution, requestedSkillName)
    )) {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        error: {
          code: -32003,
          message: "Workflow-scoped authorization permits only activation of a skill in the active workflow.",
        },
      });
    }

    // Agent Passport Interceptor: Enforce capability authorization when passport token is attached
    const passportToken = req.headers.get("x-agent-passport") || (typeof args?.passport === "string" ? args.passport : undefined);
    if (passportToken) {
      const passportCheck = await checkPassport(
        {
          passport: passportToken,
          capability: `mcp.${toolName}`,
          resource: `mcp:tool:${toolName}`,
          intent: `MCP tool execution: ${toolName}`,
        },
        { mode: "direct" }
      );

      if (passportCheck.decision === "DENY") {
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          error: {
            code: -32003,
            message: `Agent Passport Denied: capability 'mcp.${toolName}' is not authorized.`,
            data: { decisionId: passportCheck.decisionId },
          },
        });
      }

      if (passportCheck.decision === "REQUIRE_APPROVAL") {
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          error: {
            code: -32002,
            message: `Agent Passport Requires Human Approval.`,
            data: {
              decisionId: passportCheck.decisionId,
              approvalRequestId: passportCheck.approvalRequestId,
            },
          },
        });
      }

      if (passportCheck.decision === "INCONCLUSIVE") {
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          error: {
            code: -32001,
            message: `Agent Passport Inconclusive: policy evaluation failed closed.`,
            data: { decisionId: passportCheck.decisionId },
          },
        });
      }
    }

    try {
      if (toolName === "list_skills") {
        const tier = args.tier !== undefined ? Number(args.tier) : undefined;
        const domain = typeof args.domain === "string" ? args.domain.toLowerCase() : undefined;
        const search = typeof args.search === "string" ? args.search.toLowerCase() : undefined;

        const callerPlan: Plan = caller?.plan ?? "free";
        const allowedAccessLevels = describeEffectiveEntitlements(callerPlan, caller?.role === "platform_owner").accessLevels;

        let skills: Array<{
          skillName: string;
          displayName: string;
          version: string;
          tier: number;
          domain: string;
          status: string;
          accessLevel: string;
          verticalTags: string | null;
        }> = [];
        if (process.env.DATABASE_URL) {
          try {
            skills = await prisma.skill.findMany({
              where: {
                featureFlag: true,
                status: { not: "deprecated" },
                accessLevel: { in: allowedAccessLevels },
                tier: tier !== undefined ? tier : undefined,
                domain: domain ? { contains: domain, mode: "insensitive" } : undefined,
                // P2-FIX note: test skill exclusion is handled post-query in the JS filter below.
                // Prisma's NOT+startsWith generates a query that drops all rows on Neon Postgres
                // when combined with other filters, so we filter in JS instead (see publicSkills).
              },
              select: {
                skillName: true,
                displayName: true,
                version: true,
                tier: true,
                domain: true,
                status: true,
                accessLevel: true,
                verticalTags: true,
              },
              orderBy: [{ tier: "asc" }, { skillName: "asc" }],
            });
          } catch {
            skills = [];
          }
        }

        // Secondary filter: also strip any that slipped through with a trailing __ suffix
        let publicSkills = skills.filter(s => !s.skillName.startsWith("__") && !s.skillName.endsWith("__"));

        // Fallback: If DB table is empty (e.g. test runner or offline environment without DB seed), read from filesystem registry
        if (publicSkills.length === 0) {
          const fsSkills = await getAllSkills();
          publicSkills = fsSkills
            .filter(s => s.status !== "deprecated" && !s.skillName.startsWith("__") && !s.skillName.endsWith("__"))
            .filter(s => allowedAccessLevels.includes(s.accessLevel))
            .filter(s => tier === undefined || s.tier === tier)
            .filter(s => !domain || (s.domain && s.domain.toLowerCase().includes(domain)))
            .map(s => ({
              skillName: s.skillName,
              displayName: s.displayName,
              version: s.version,
              tier: s.tier,
              domain: s.domain,
              status: s.status,
              accessLevel: s.accessLevel,
              verticalTags: [s.vertical, ...(s.tags || [])].filter(Boolean).join(", "),
            }));
        }

        let filtered = search
          ? publicSkills.filter(
            s =>
              s.skillName.toLowerCase().includes(search) ||
              s.displayName.toLowerCase().includes(search) ||
              s.domain.toLowerCase().includes(search) ||
              (s.verticalTags && s.verticalTags.toLowerCase().includes(search))
          )
          : publicSkills;

        // If search returned 0 results from DB (e.g. DB tags not synced with filesystem registry), fall back to searching filesystem
        if (search && filtered.length === 0) {
          const fsSkills = await getAllSkills();
          const fsMatches = fsSkills
            .filter(s => s.status !== "deprecated" && !s.skillName.startsWith("__") && !s.skillName.endsWith("__"))
            .filter(s => allowedAccessLevels.includes(s.accessLevel))
            .filter(s => tier === undefined || s.tier === tier)
            .filter(s => !domain || (s.domain && s.domain.toLowerCase().includes(domain)))
            .filter(s => {
              const tagStr = [s.vertical, ...(s.tags || [])].filter(Boolean).join(" ").toLowerCase();
              return (
                s.skillName.toLowerCase().includes(search) ||
                s.displayName.toLowerCase().includes(search) ||
                (s.domain && s.domain.toLowerCase().includes(search)) ||
                tagStr.includes(search)
              );
            })
            .map(s => ({
              skillName: s.skillName,
              displayName: s.displayName,
              version: s.version,
              tier: s.tier,
              domain: s.domain,
              status: s.status,
              accessLevel: s.accessLevel,
              verticalTags: [s.vertical, ...(s.tags || [])].filter(Boolean).join(", "),
            }));

          if (fsMatches.length > 0) {
            filtered = fsMatches;
          }
        }

        const isAuthenticated = !!caller;
        const authFooter = isAuthenticated
          ? `\n\n---\n✅ **Authenticated** — use \`activate_skill\` to load any skill into your context.`
          : `\n\n---\n🔒 **Unauthenticated** — \`activate_skill\` and all write tools require a Bearer token.\nGet your API key at: https://founderskillos.xyz/dashboard/keys\nPass it as: \`Authorization: Bearer <your-api-key>\``;

        const text = [
          `# SkillOS Labs Inc Registry (${filtered.length} Skills Available)`,
          "",
          ...filtered.map(s => `- **${s.displayName}** (\`${s.skillName}\` v${s.version}) — Tier ${s.tier} [${s.domain}] (${s.accessLevel})`),
          authFooter,
        ].join("\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text }],
          },
        });
      }

      // ── get_skill_info ───────────────────────────────────────────────────────
      if (toolName === "get_skill_info") {
        const skillName = args.skill_name || args.skillName;
        const normalized = skillName ? skillName.replace(/-/g, "_") : "";
        const hyphenated = skillName ? skillName.replace(/_/g, "-") : "";

        const record = await prisma.skill.findFirst({
          where: {
            featureFlag: true,
            status: { not: "deprecated" },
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

        const artifact = await loadVerifiedSkillArtifact(skillName);
        if (!artifact) {
          return toolError(id, "SKILL_ARTIFACT_UNAVAILABLE", `Skill '${skillName}' has no readable canonical registry artifact.`, 503, requestId);
        }

        const registrySkill = artifact.skill;
        const artifactContent = registrySkill.content;
        // Use raw file content (includes YAML frontmatter) so the SDS `metadata` component
        // pattern (^---\n...\n---) can match; gray-matter strips frontmatter from .content
        const validation = validateSdsArtifact(artifact.rawContent || artifactContent || record.content);
        // Normalise stored path: strip leading ../ sequences and use forward slashes
        // so the path is always repo-root-relative regardless of where sync-registry.ts ran.
        const normalizedPath = registrySkill.filePath
          .replace(/^(?:\.\.[/\\])+/, "")
          .replace(/\\/g, "/");

        const contentHash = artifact.sha256;

        const failureModesMatch = artifactContent.match(/##\s+(?:Component\s+7\b|[^\n]*\bFailure\s+Mode[^\n]*)([\s\S]*?)(?=\n##\s+|$)/i);
        const failureModesText = failureModesMatch ? failureModesMatch[1].trim() : "No failure modes section documented.";

        const boundariesMatch = artifactContent.match(/##\s+(?:Component\s+4\b|[^\n]*\bCapability\s+Bound[^\n]*)([\s\S]*?)(?=\n##\s+|$)/i);
        const boundariesText = boundariesMatch ? boundariesMatch[1].trim() : "General domain application boundaries apply.";

        const info = [
          `# Skill Information: ${record.displayName}`,
          `- **Name:** \`${record.skillName}\``,
          `- **Version:** ${record.version}`,
          ...(record.version !== registrySkill.version
            ? [`- **Artifact Version:** ${registrySkill.version}`, "- **Metadata Notice:** Database and canonical artifact versions differ; activation uses the canonical artifact."]
            : []),
          `- **Tier:** Tier ${record.tier}`,
          `- **Domain:** ${record.domain}`,
          `- **Status:** ${record.status}`,
          `- **Access Level:** ${record.accessLevel}`,
          `- **License:** ${record.license}`,
          `- **File Path:** \`${normalizedPath}\``,
          `- **Content Fingerprint (SHA-256):** \`${contentHash}\``,
          `- **Vertical Tags:** ${record.verticalTags || registrySkill.tags.join(", ") || "None"}`,
          "",
          "## SDS Compliance Status",
          validation.structuralValid
            ? `✅ All 13 canonical SDS components are present (Quality Score: ${validation.qualityScore}%).`
            : `⚠️ SDS Incomplete — Missing: ${validation.missing.join(", ")}.`,
          ...(validation.issues.length > 0 ? [`- **Quality Notices:** ${validation.issues.join("; ")}`] : []),
          "",
          "## Capability Boundaries & Limits",
          truncateSkillInfoSection(boundariesText, 1000),
          "",
          "## Failure Modes & Risk Mitigations",
          truncateSkillInfoSection(failureModesText, 1200),
        ].join("\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: info }],
          },
        });
      }

      // ── skill_version_history ────────────────────────────────────────────────
      if (toolName === "skill_version_history") {
        const skillName = args.skill_name || args.skillName;
        if (!skillName) return toolError(id, "INVALID_PARAMS", "skill_name is required.");

        const skill = await prisma.skill.findFirst({
          where: {
            OR: [
              { skillName },
              { skillName: skillName.replace(/-/g, "_") },
              { skillName: skillName.replace(/_/g, "-") },
            ],
          },
        });

        if (!skill) {
          return toolError(id, "NOT_FOUND", `Skill '${skillName}' not found in registry.`);
        }

        const contributions = await prisma.contribution.findMany({
          where: { skillName: skill.skillName },
          orderBy: { createdAt: "desc" },
          take: 20,
          include: {
            user: { select: { githubHandle: true, name: true } },
          },
        });

        const normalizedPath = (skill.filePath || "")
          .replace(/^(?:\.\.[/\\])+/, "")
          .replace(/\\/g, "/");

        const historyLines = [
          `# Version History & Provenance: ${skill.displayName}`,
          `- **Current Version:** v${skill.version}`,
          `- **Status:** ${skill.status}`,
          `- **Tier:** Tier ${skill.tier}`,
          `- **Access Level:** ${skill.accessLevel}`,
          `- **Registry Path:** \`${normalizedPath}\``,
          `- **Last Synchronized:** ${skill.updatedAt.toISOString()}`,
          "",
          "## Contribution & Review Ledger",
        ];

        if (contributions.length === 0) {
          historyLines.push("No external community contributions recorded. Maintained via canonical genesis registry.");
        } else {
          for (const c of contributions) {
            const author = c.user?.githubHandle ? `@${c.user.githubHandle}` : c.user?.name || "Anonymous";
            const date = new Date(c.createdAt).toLocaleDateString("en-GB");
            historyLines.push(`- **${date}** [${c.type.toUpperCase()}] status: \`${c.status}\` by ${author}${c.reviewNotes ? ` — "${c.reviewNotes}"` : ""}`);
          }
        }

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: historyLines.join("\n") }],
          },
        });
      }

      // ── memory_search ────────────────────────────────────────────────────────
      if (toolName === "memory_search") {
        // Memory is owner-scoped. Even seeded records can include internal
        // operational context, so discovery callers must not enumerate it.
        if (!caller) {
          return toolError(id, "AUTH_REQUIRED", "Authentication is required to search caller-scoped memory.", 401);
        }
        const query = typeof args.query === "string" ? args.query.trim() : "";
        if (!query) return toolError(id, "INVALID_PARAMS", "query is required.");
        const category = typeof args.category === "string" ? args.category.trim() : undefined;
        const limit = Math.min(50, Math.max(1, Number(args.limit) || 10));

        const records = await prisma.memoryRecord.findMany({
          where: {
            AND: [
              { OR: [{ userId: caller.userId }, { userId: null }, { isSeeded: true }] },
              ...(category ? [{ category }] : []),
              {
                OR: [
                  { title: { contains: query, mode: "insensitive" } },
                  { content: { contains: query, mode: "insensitive" } },
                  { authorSkill: { contains: query, mode: "insensitive" } },
                ],
              },
            ],
          },
          orderBy: { timestamp: "desc" },
          take: limit,
        });

        const output = [
          `# Memory Records matching "${query}" (${records.length} found)`,
          ...records.map((r, i) =>
            `### ${i + 1}. ${r.title} [${r.category.toUpperCase()}]\n` +
            `- **Author:** ${r.authorSkill || "System"}\n` +
            `- **Tags:** ${r.tags.join(", ") || "none"}\n` +
            `- **Recorded:** ${r.timestamp.toISOString()}\n\n` +
            `${r.content.slice(0, 400)}${r.content.length > 400 ? "…" : ""}`
          ),
        ].join("\n\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: output }],
          },
        });
      }

      // ── deployment_validate ──────────────────────────────────────────────────
      if (toolName === "deployment_validate") {
        const constitution = args.constitution as unknown as DeploymentConstitution;
        if (!constitution || typeof constitution !== "object") {
          return toolError(id, "INVALID_PARAMS", "constitution object is required.");
        }

        const report = validateDeploymentConstitution(constitution);

        const summary = [
          `# Deployment Constitution Validation (DCS v1.1)`,
          `- **Verdict:** ${report.verdict}`,
          `- **Certifiable:** ${report.certifiable ? "YES" : "NO"}`,
          "",
          "## Gate Check Results",
          ...report.gates.map((g) => `- [${g.result}] **${g.gateId}** (${g.name})${g.reason ? `: ${g.reason}` : ""}`),
        ];

        if (report.failedGates.length > 0) {
          summary.push("", `## Failed Gates: ${report.failedGates.join(", ")}`);
        }
        if (report.inconclusiveGates.length > 0) {
          summary.push("", `## Inconclusive Gates: ${report.inconclusiveGates.join(", ")}`);
        }

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: summary.join("\n") }],
          },
        });
      }

      // ── system_health ────────────────────────────────────────────────────────
      // P1-FIX: system_health must reflect actual tool reachability, not just DB connectivity.
      // A health check that passes while activate_skill returns 401 is a false positive.
      // This now reports: authentication status, effective tool access tier, and DB state.
      if (toolName === "system_health") {
        try {
          await prisma.$queryRaw`SELECT 1`;
          const isAdmin = caller?.role === "admin" || caller?.role === "platform_owner";
          const isAuthenticated = !!caller;

          const [skillsCount, memoryCount] = await Promise.all([
            prisma.skill.count().catch(() => 0),
            prisma.memoryRecord.count().catch(() => 0),
          ]);

          // Activation uses immutable registry artifacts for content and database rows
          // only for policy metadata. Probe both dependencies, not a mutable content
          // column that can make health green while every activation serves stale text.
          const [registrySkills, policyRows, activationCanary, connectorCatalog] = await Promise.all([
            getAllSkills(),
            prisma.skill.findMany({
              where: { featureFlag: true, status: { not: "deprecated" } },
              select: { skillName: true },
            }),
            checkActivationCanary(),
            prisma.connector.count().then(() => "ok" as const).catch(() => "down" as const),
          ]);
          const policyNames = new Set(policyRows.flatMap((row) => [
            row.skillName,
            row.skillName.replace(/-/g, "_"),
            row.skillName.replace(/_/g, "-"),
          ]));
          const unloadableSkills = registrySkills.filter((skill) => skill.content.trim().length < 100);
          const skillsWithoutPolicy = registrySkills.filter((skill) => !policyNames.has(skill.skillName) && !policyNames.has(skill.slug));
          const registryReady = registrySkills.length > 0 && unloadableSkills.length === 0;
          const activationReady = registryReady && activationCanary.status === "ok" && skillsWithoutPolicy.length === 0;
          const capabilityStatus = (ok: boolean): "ok" | "degraded" | "down" => ok ? "ok" : "down";
          const researchStatus = process.env.TAVILY_API_KEY ? "ok" : "degraded";
          const validationStatus = registryReady ? "ok" : "down";

          // Derive real platform status
          const platformStatus = activationReady && isAuthenticated
            ? "Operational"
            : !activationReady
              ? "Degraded — registry artifact or entitlement metadata probe failed; some activate_skill calls cannot be trusted"
              : "Partial — activate_skill requires authentication";

          const toolsAvailable = isAuthenticated
            ? `${MCP_TOOLS.length} active runtime tools (all tools accessible)`
            : `${MCP_TOOLS.length} active runtime tools; discovery tools are public while activate_skill and write tools require authentication`;

          const healthReport = [
            "# SkillOS Labs Inc Platform Health",
            `- **Status:** ${platformStatus}`,
            `- **Database:** Connected (Neon PostgreSQL)`,
            `- **Entitlement Metadata Probe:** ${skillsWithoutPolicy.length === 0 ? `✅ PASS (${registrySkills.length} registry artifacts have entitlement metadata)` : `❌ FAIL — ${skillsWithoutPolicy.length} artifact(s) lack entitlement metadata`}`,
            `- **Activation Canary:** ${activationCanary.status === "ok" ? "✅ PASS" : "❌ FAIL"} — ${activationCanary.message}`,
            `- **Capabilities:** ${JSON.stringify({
              registry_read: { status: capabilityStatus(registryReady), lastChecked: new Date().toISOString() },
              activation: { status: capabilityStatus(activationReady), lastChecked: activationCanary.checkedAt },
              research: { status: researchStatus, lastChecked: new Date().toISOString() },
              validation: { status: validationStatus, lastChecked: new Date().toISOString() },
              connectors: { status: connectorCatalog, lastChecked: new Date().toISOString(), evidence: "catalog_read_only" },
            })}`,
            `- **Authentication:** ${isAuthenticated ? `✅ Authenticated (role: ${caller.role}, plan: ${caller.plan})` : "🔒 Unauthenticated — activate_skill and all write tools are unavailable"}`,
            `- **Timestamp:** ${new Date().toISOString()}`,
            `- **Runtime Tools:** ${toolsAvailable}`,
            ...(isAdmin
              ? [
                `- **Registered Skills:** ${skillsCount}`,
                `- **Stored Memories:** ${memoryCount}`,
              ]
              : []),
            ...(!isAuthenticated
              ? [
                "",
                "## How to Authenticate",
                "1. Go to https://founderskillos.xyz/dashboard/keys to generate an API key",
                "2. Add it to your MCP client config: `Authorization: Bearer <your-api-key>`",
                "3. Or download the pre-configured MCP config at: https://founderskillos.xyz/api/mcp/config?client=claude",
              ]
              : []),
          ].join("\n");

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: healthReport }],
            },
          });
        } catch {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [
                {
                  type: "text",
                  text: "# SkillOS Labs Inc Platform Health\n- **Status:** Degraded\n- **Database:** Disconnected or unreachable\n- **Timestamp:** " + new Date().toISOString(),
                },
              ],
              isError: true,
            },
          });
        }
      }

      // ── get_skill_routing (PUBLIC DISCOVERY) ─────────────────────────────────
      // F3-FIX: Dynamic keyword & domain routing with verified database slugs,
      // explicit AMBIGUOUS handling, and NO_MATCH state (no manufactured software_architect fallback).
      if (toolName === "get_skill_routing") {
        const query = typeof args.query === "string" ? args.query.trim() : "";
        if (!query) {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: "# SkillOS Labs Inc Skill Routing\n- **Status:** `INVALID_INPUT`\n- **Message:** Please provide a `query` string describing your task or domain.",
              }],
            },
          });
        }

        const qLower = query.toLowerCase();

        // 1. Generic / ambiguous queries detection
        const genericPatterns = [
          /^help(\s+me)?(\s+with\s+(my\s+)?project)?$/i,
          /^build\s+(an?\s+)?(app|project|website|system)$/i,
          /^(i\s+need\s+)?help(\s+please)?$/i,
          /^(what\s+can\s+you\s+do|how\s+to\s+use|where\s+to\s+start|hello|hi|hey)$/i,
          /^(help\s+me\s+)?build\s+an?\s+app$/i,
          /^what\s+(can|do)\s+you/i,
        ];
        const isAmbiguous = genericPatterns.some((p) => p.test(qLower));

        if (isAmbiguous) {
          const text = [
            "# SkillOS Labs Inc Skill Routing",
            "- **Status:** `AMBIGUOUS`",
            "- **Guidance:** Your query is too general to route to a single specialist.",
            "- **Clarification Question:** What specific domain, framework, or compliance standard are you working with?",
            "",
            "### Recommended Entrypoints for Architecture & Scoping:",
            "- `software_architect` (Tier 0) — System architecture, distributed boundaries, and component design",
            "- `systems_thinking` (Tier 0) — Socio-technical complexity, leverage points, and tradeoff analysis",
            "- `codebase_audit_before_build` (Tier 0) — Pre-build inspection protocol and security sanity check",
            "",
            "Include your vertical or tech stack (e.g. Next.js, Postgres, Kenya DPA compliance, Paystack payments, Docker) to route directly to a specialist.",
          ].join("\n");

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text }] },
          });
        }

        // 2. Fetch active skills from registry to guarantee recommended slugs exist
        let allSkills: Array<{ skillName: string; displayName: string; domain: string; tier: number; verticalTags: string | null }> = [];
        if (process.env.DATABASE_URL) {
          try {
            allSkills = await prisma.skill.findMany({
              where: { featureFlag: true, status: { not: "deprecated" } },
              select: { skillName: true, displayName: true, domain: true, tier: true, verticalTags: true },
            });
          } catch {
            allSkills = [];
          }
        }
        let activeSkills = allSkills.filter((s) => !s.skillName.startsWith("__") && !s.skillName.endsWith("__"));
        if (activeSkills.length === 0) {
          const fsSkills = await getAllSkills();
          activeSkills = fsSkills
            .filter((s) => s.status !== "deprecated" && !s.skillName.startsWith("__") && !s.skillName.endsWith("__"))
            .map((s) => ({
              skillName: s.skillName,
              displayName: s.displayName,
              domain: s.domain,
              tier: s.tier,
              verticalTags: [s.vertical, ...(s.tags || [])].filter(Boolean).join(", "),
            }));
        }

        // Domain synonym & keyword mapping
        const domainSynonyms: Record<string, string[]> = {
          "legal_specialist": ["kenya dpa", "dpa", "gdpr", "cookie", "consent", "privacy", "compliance", "regulation", "statute", "contract", "legal", "terms of service", "lease agreement", "lease", "agreement", "tenant", "landlord", "nda"],
          // Routing fix R1: added "injection", "sql injection", "xss", "csrf", "rce" so security-framed SQL queries
          // (e.g. "SQL injection prevention") score higher here than in postgresql_specialist.
          "cybersecurity-specialist": ["security", "vulnerability", "cve", "threat", "auth", "oauth", "penetration", "exfiltration", "exploit", "attack", "firewall", "audit", "injection", "sql injection", "xss", "csrf", "rce", "insecure", "owasp", "zero-day", "threat model"],
          "security_principles": ["security principles", "threat modeling", "least privilege", "defense in depth", "crypto", "secure coding"],
          "fintech-specialist": ["paystack", "stripe", "m-pesa", "mpesa", "payment", "banking", "transaction", "fintech", "daraja", "pci", "settlement", "sacco", "cbk", "covenant", "lending", "microfinance", "credit union"],
          "financial-due-diligence": ["due diligence", "valuation", "balance sheet", "ebitda", "cap table", "financial audit", "irr"],
          "nextjs_expert": ["nextjs", "next.js", "middleware", "app router", "pages router", "ssr", "server components", "rsc", "vercel"],
          "react_expert": ["react", "jsx", "hooks", "usestate", "useeffect", "frontend component"],
          "mobile_specialist": ["mobile", "react native", "flutter", "ios", "android", "expo", "swift", "kotlin", "app store", "play store", "mobile app", "learning app"],
          // Routing fix R1: removed bare "sql" — it was too greedy and hijacked security queries like
          // "SQL injection prevention". Replaced with more specific postgres-context terms.
          "postgresql_specialist": ["postgres", "postgresql", "psql", "pg_", "migration", "indexing", "acid", "query optimization", "explain analyze", "vacuum", "pg_stat"],
          "database_specialist": ["database", "schema", "nosql", "prisma", "orm", "relational", "sql schema"],
          "frontend_specialist": ["frontend", "ui", "css", "html", "tailwind", "styling", "layout", "web design"],
          "backend_specialist": ["backend", "api", "rest", "rpc", "graphql", "server", "microservice"],
          "docker_specialist": ["docker", "container", "dockerfile", "docker-compose", "image build"],
          "devops_specialist": ["devops", "kubernetes", "k8s", "ci/cd", "pipeline", "infrastructure", "terraform", "sre", "ci cd", "continuous integration", "deployment"],
          "hallucination_guard": ["hallucination", "ai safety", "grounding", "fact check", "verifiable", "claim verification", "eval suite", "evals", "eval", "hallucination eval"],
          "healthcare-specialist": ["healthcare", "clinical", "medical", "hipaa", "patient", "ehr", "telemedicine", "patient discharge", "discharge"],
          "agriculture_specialist": ["agriculture", "farming", "crop", "irrigation", "soil", "agritech", "maize", "harvest", "nakuru", "agronomy"],
          "real_estate_specialist": ["real estate", "property", "tenancy", "mortgage", "housing", "land", "lease agreement", "rent", "landlord"],
          // Routing fix R2: added last-mile/delivery/fleet/dispatch keywords missing from logistics
          "logistics_specialist": ["logistics", "supply chain", "inventory", "freight", "warehouse", "shipping", "last mile", "last-mile", "delivery", "fleet", "dispatch", "fulfillment", "fulfilment", "courier", "tracking", "3pl", "cargo", "transport", "mombasa-kampala", "mombasa port", "freight corridor", "northern corridor", "haulage"],
          "retail_specialist": ["retail", "ecommerce", "e-commerce", "checkout", "cart", "inventory"],
          "media_specialist": ["media", "entertainment", "copyright", "streaming", "drm", "digital rights"],
          "energy_specialist": ["energy", "power", "grid", "solar", "utilities", "electricity", "mini-grid", "minigrid", "renewable", "photovoltaic", "forecasting"],
          "education_specialist": ["education", "edtech", "learning", "curriculum", "student", "pedagogy"],
          "government_specialist": ["government", "civic", "public sector", "procurement", "municipality", "portal compliance", "county government", "county"],
          "manufacturing_specialist": ["manufacturing", "industrial", "iot", "factory", "assembly"],
          "data_science_specialist": ["data science", "analytics", "pandas", "data pipeline", "statistics"],
          "ml_ai_specialist": ["machine learning", "deep learning", "neural network", "fine-tuning", "rag", "embedding"],
          "agentic_workflow_specialist": ["agentic", "agent workflow", "multi-agent", "autonomous agent"],
          "software_architect": ["software architect", "system architecture", "scalability", "distributed system", "clean architecture", "microservices", "microservice", "service-oriented", "soa", "design patterns", "scalable", "architecture"],
          "systems_thinking": ["systems thinking", "feedback loop", "complex system", "tradeoff"],
        };

        const scoredCandidates: Array<{ skillName: string; displayName: string; tier: number; domain: string; score: number; terms: string[] }> = [];

        for (const skill of activeSkills) {
          let score = 0;
          const matchedTerms: string[] = [];
          const sName = skill.skillName.toLowerCase();
          const sDom = skill.domain.toLowerCase();

          if (qLower.includes(sName) || qLower.includes(sName.replace(/[-_]/g, " "))) {
            score += 40;
            matchedTerms.push(skill.skillName);
          }
          if (qLower.includes(sDom)) {
            score += 25;
            matchedTerms.push(skill.domain);
          }

          const keywords = domainSynonyms[skill.skillName] || [];
          for (const kw of keywords) {
            // Use word-boundary matching for single-word keywords to avoid cross-domain
            // partial matches (e.g. "arch" inside "search" matching software_architect).
            const kwRegex = kw.includes(" ")
              ? new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
              : new RegExp(`(?<![a-z0-9_-])${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9_-])`, "i");
            if (kwRegex.test(qLower)) {
              // Longer, multi-word matches carry higher weight than short single words
              const weight = kw.includes(" ") ? 30 : 20;
              score += weight;
              matchedTerms.push(kw);
            }
          }

          if (skill.verticalTags) {
            const tags = skill.verticalTags.toLowerCase().split(",").map((t) => t.trim());
            for (const tag of tags) {
              if (tag && qLower.includes(tag)) {
                score += 15;
                matchedTerms.push(tag);
              }
            }
          }

          if (score > 0) {
            scoredCandidates.push({
              skillName: skill.skillName,
              displayName: skill.displayName,
              tier: skill.tier,
              domain: skill.domain,
              score: Math.min(100, score),
              terms: [...new Set(matchedTerms)],
            });
          }
        }

        scoredCandidates.sort((a, b) => b.score - a.score);

        // 3. Out of domain check (NO_MATCH)
        if (scoredCandidates.length === 0) {
          const text = [
            "# SkillOS Labs Inc Skill Routing",
            "- **Status:** `NO_MATCH`",
            "- **Verdict:** No matching governed skill found in registry.",
            "- **Explanation:** The SkillOS Labs Inc registry specializes in software architecture, security, compliance, financial technology, AI governance, and mission-critical engineering verticals.",
            "- **Next Steps:** Call `list_skills` to view all 54 active governed skills, or rephrase with technical/domain terms.",
          ].join("\n");

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text }] },
          });
        }

        const top = scoredCandidates[0];
        const alternates = scoredCandidates.slice(1, 4);

        const text = [
          `# SkillOS Labs Inc Routing Recommendation`,
          `- **Recommended Skill:** \`${top.skillName}\` (${top.displayName})`,
          `- **Tier:** Tier ${top.tier} [${top.domain}]`,
          `- **Match Confidence Score:** ${top.score}`,
          `- **Rationale:** Matched domain indicators: ${top.terms.join(", ")}.`,
          "",
          ...(alternates.length > 0
            ? [
              "### Alternate Specialists:",
              ...alternates.map((a) => `- \`${a.skillName}\` (${a.displayName}, Tier ${a.tier}) — Score: ${a.score}`),
              "",
            ]
            : []),
          `To inspect this skill's SDS specification and failure modes, call: \`get_skill_info(skill_name: "${top.skillName}")\`.`,
        ].join("\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text }] },
        });
      }

      // P0-FIX / P3-FIX: Actionable auth gate with resolution path.
      if (!caller) {
        const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";
        const resolution = [
          `AUTH_REQUIRED: Authentication required for tool '${toolName}'. A valid API key or authenticated session is required.`,
          "",
          "### How to Authenticate:",
          `1. Generate an API key at: ${base}/dashboard/keys`,
          "2. Configure your MCP client header: `Authorization: Bearer <your-api-key>`",
          `3. Or download a pre-configured MCP config at: ${base}/api/mcp/config?client=claude`,
          `4. For OAuth token issuance: use ${base}/api/oauth/token`,
          "",
          "### Available Public Discovery Tools (No Auth Required):",
          "- `list_skills`: Browse all 54 governed skills in the registry",
          "- `get_skill_routing`: Route a task or question to the best specialist skill",
          "- `get_skill_info`: View complete skill SDS specification, failure modes, and SHA-256 fingerprint",
          "- `skill_version_history`: View provenance and contribution audit ledger",
          "- `deployment_validate`: Validate deployment constitutions against DCS v1.1 gates",
          "- `system_health`: Gateway operational status and connection health",
        ].join("\n");

        return NextResponse.json(
          {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: resolution }],
              isError: true,
            },
          },
          { status: 401 },
        );
      }

      // ── skill_validate (AUTHENTICATED) ───────────────────────────────────────
      // F4-FIX: Validates both structural presence and content substance / placeholders.
      if (toolName === "skill_validate") {
        const validation = validateSdsArtifact(args.content);
        const text = JSON.stringify(
          {
            structuralVerdict: validation.structuralValid ? "PASS" : "FAIL",
            structuralScore: `${validation.present.length}/13`,
            qualityVerdict: validation.valid ? "PASS" : validation.structuralValid ? "NEEDS_REVISION" : "FAIL",
            qualityScore: `${validation.qualityScore}%`,
            substancePassed: validation.substancePassed,
            substanceIssues: validation.issues,
            results: SDS_COMPONENTS.map((component) => ({
              component,
              status: !validation.present.includes(component)
                ? "MISSING"
                : validation.issues.some((issue) => issue.includes(`Component '${component}'`))
                  ? "REJECTED"
                  : "PRESENT",
            })),
            nextStep: validation.valid
              ? "Run skill_contribute to submit this validated artifact for human review."
              : validation.issues.length > 0 && !validation.valid
                ? "Resolve all substance issues flagged above before submitting. This artifact will be rejected on contribution."
                : validation.structuralValid
                  ? "Resolve the substance and placeholder notices above before submitting."
                  : "Add all missing SDS components and validate again.",
          },
          null,
          2
        );
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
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

        const [record, artifact] = await Promise.all([
          prisma.skill.findFirst({
            where: {
              featureFlag: true,
              status: { not: "deprecated" },
              OR: [{ skillName }, { skillName: normalized }, { skillName: hyphenated }],
            },
          }),
          loadVerifiedSkillArtifact(skillName),
        ]);

        if (!artifact) {
          return toolError(id, "SKILL_NOT_FOUND", `Skill '${skillName}' not found in SkillOS Labs Inc registry.`, 404, requestId);
        }

        const registrySkill = artifact.skill;

        if (registrySkill.content.trim().length < 100) {
          return toolError(id, "SKILL_ARTIFACT_UNLOADABLE", `Skill '${skillName}' has no loadable registry artifact. No activation was performed.`, 503, requestId);
        }

        const effectiveRecord = record ?? {
          skillName: registrySkill.skillName,
          accessLevel: registrySkill.accessLevel,
          featureFlag: true,
          status: registrySkill.status,
        };

        // Scope check: API keys with comma-separated skill-name allowlists are checked here.
        // OAuth JWT tokens carry IETF-style space-separated scopes ("mcp:read", "mcp:write",
        // "mcp:admin") — these must be treated as full access, not skill-name filters.
        // Session-authenticated callers always get scope: "full".
        const isOAuthScope = /^mcp:/.test(caller.scope) || caller.scope.split(" ").every((s) => s.startsWith("mcp:"));
        const allowedSkillNames = caller.scope === "full" || caller.scope === "read_only" || isOAuthScope
          ? null
          : caller.scope.split(",").map((scopeEntry) => scopeEntry.trim());
        if (allowedSkillNames && !allowedSkillNames.includes(effectiveRecord.skillName) && !allowedSkillNames.includes(skillName)) {
          return toolError(id, "FORBIDDEN", "This skill is outside the API key's permitted scope.", 403, requestId);
        }

        let entitlement;
        try {
          entitlement = await checkEntitlement({
            userId: caller.userId,
            plan: caller.plan,
            orgId: caller.orgId,
            role: caller.role,
            founderAccess: caller.role === "platform_owner",
            skillAccessLevel: effectiveRecord.accessLevel as SkillAccessLevel,
            skillName: effectiveRecord.skillName,
          });
        } catch (error) {
          console.error("[mcp] entitlement check failed", {
            requestId,
            errorType: error instanceof Error ? error.name : "unknown",
          });
          return toolError(id, "ENTITLEMENT_CHECK_FAILED", "Skill entitlement could not be verified. No activation was performed.", 503, requestId);
        }
        if (!entitlement.allowed) {
          return toolError(id, "FORBIDDEN", entitlement.reason === "plan_insufficient" ? "Your plan does not include this skill." : "Your activation quota has been reached.", 403, requestId);
        }

        // Return the exact immutable registry artifact. Database content is never
        // used here: it is mutable operational state, not published provenance.
        const artifactSha256 = artifact.sha256;
        const responseText = [
          `# SkillOS Labs Inc Skill Activated: ${registrySkill.displayName} (v${registrySkill.version})`,
          `- **Tier:** ${registrySkill.tier}`,
          `- **Domain:** ${registrySkill.domain}`,
          `- **Status:** ${registrySkill.status}`,
          `- **Access Level:** ${effectiveRecord.accessLevel}`,
          `- **Artifact SHA-256:** ${artifactSha256}`,
          "",
          "---",
          "",
          registrySkill.content,
        ].join("\n");

        recordUsage({
          userId: caller.userId,
          plan: caller.plan,
          orgId: caller.orgId,
          role: caller.role,
          skillAccessLevel: effectiveRecord.accessLevel as SkillAccessLevel,
          skillName: registrySkill.skillName,
        }).catch((error) => {
          // Usage telemetry must not turn a successful, authorized activation into
          // a generic server error. The artifact has already passed all gates.
          console.error("[mcp] activation telemetry failed", {
            requestId,
            errorType: error instanceof Error ? error.name : "unknown",
          });
        });

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: responseText }],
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
          "# Available SkillOS Labs Inc Tool Connectors",
          "> Note: This lists connector integrations available in the SkillOS Labs Inc catalog. To check which connectors have active credentials configured for your account, call `connector_status`.",
          "",
          ...(connectors.length === 0
            ? ["No connector records are currently configured in catalog."]
            : connectors.map((connector) => `- **${connector.name}** (\`${connector.slug}\`) — ${connector.category}; ${connector.authType}; Catalog status: available`)),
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
        const slug = typeof args.slug === "string" ? args.slug.trim() : "";
        if (!slug || !/^[a-z0-9_-]{2,64}$/.test(slug)) {
          return toolError(id, "INVALID_INPUT", "slug must be a connector identifier containing lowercase letters, numbers, hyphens, or underscores.", 400);
        }
        try {
          const { probeStoredConnector } = await import("@/lib/connector-probe");
          const probe = await probeStoredConnector({ userId: caller.userId, slug });
          if (!probe.ok) {
            const status = probe.code === "CONNECTOR_NOT_FOUND"
              ? "unknown_connector"
              : probe.code === "CREDENTIAL_NOT_FOUND"
                ? "not_connected"
                : "unhealthy";
            return NextResponse.json({
              jsonrpc: "2.0",
              id,
              result: {
                content: [{ type: "text", text: JSON.stringify({ status, code: probe.code, message: probe.message }, null, 2) }],
                isError: true,
              },
            });
          }
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  status: "healthy",
                  verificationLevel: probe.verificationLevel,
                  testedAt: probe.testedAt.toISOString(),
                  message: probe.message,
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          console.error("[mcp] connector probe failed", {
            requestId,
            errorType: error instanceof Error ? error.name : "unknown",
          });
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify({ status: "unhealthy", code: "CONNECTOR_TEST_FAILED", message: "The connector test could not be completed." }, null, 2) }],
              isError: true,
            },
          });
        }
      }

      if (toolName === "chain_skills") {
        const { handleChainSkills } = await import("@/lib/mcp-tools-fixed");
        return await handleChainSkills(args, caller, id, requestId);
      }

      if (toolName === "create_workflow") {
        const task = typeof args.task === "string" ? args.task.trim() : "";
        const model = typeof args.model === "string" ? args.model.trim() : undefined;
        if (task.length < 10 || task.length > 4_000) {
          return toolError(id, "INVALID_INPUT", "task must be between 10 and 4,000 characters.", 400);
        }
        let skillCatalog: Array<{ skillName: string; displayName: string; domain: string }> = [];
        if (process.env.DATABASE_URL) {
          try {
            skillCatalog = await prisma.skill.findMany({
              where: { featureFlag: true, status: { not: "deprecated" } },
              select: { skillName: true, displayName: true, domain: true },
              orderBy: [{ tier: "asc" }, { skillName: "asc" }],
              take: 80,
            });
          } catch {
            skillCatalog = [];
          }
        }
        if (skillCatalog.length === 0) {
          const fsSkills = await getAllSkills();
          skillCatalog = fsSkills.map((s) => ({ skillName: s.skillName, displayName: s.displayName, domain: s.domain }));
        }
        try {
          const { designWorkflow } = await import("@/lib/workflow-designer");
          const proposal = await designWorkflow({ task, catalog: skillCatalog, model, userId: caller.userId });
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  status: "proposed_not_persisted",
                  rationale: proposal.rationale,
                  requiresApproval: proposal.requiresApproval,
                  stages: proposal.stages,
                  dag: {
                    nodes: proposal.dag.nodes.map((n) => ({
                      id: n.id,
                      label: n.label,
                      sublabel: n.sublabel,
                      type: n.type,
                      layer: n.layer,
                      x: n.x,
                      y: n.y,
                    })),
                    edges: proposal.dag.edges.map((e) => ({
                      from: e.from,
                      to: e.to,
                      path: e.path,
                    })),
                    width: proposal.dag.width,
                    height: proposal.dag.height,
                  },
                  limitations: proposal.limitations,
                  modelTokensUsed: proposal.tokensUsed,
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          if (error instanceof ModelProviderNotConfiguredError) {
            return toolError(id, "MODEL_PROVIDER_UNAVAILABLE", error.message, 503, requestId);
          }
          console.error("[mcp] create_workflow failed", error instanceof Error ? error.message : "unknown");
          return toolError(id, "WORKFLOW_DESIGN_UNAVAILABLE", "Workflow design could not produce a validated proposal. No workflow was created.", 503, requestId);
        }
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
          select: { id: true, name: true, status: true, triggerType: true, requiresApproval: true, definition: true, updatedAt: true },
          orderBy: { updatedAt: "desc" },
          take: 25,
        });
        const text = workflows.length === 0
          ? "No workflows found."
          : ["# Workflows", "", ...workflows.map(
            (w) => {
              let gateState = "None";
              if (w.requiresApproval) {
                try {
                  const def = JSON.parse(w.definition) as { approvalGate?: { approved?: boolean; approvedAt?: string } };
                  gateState = def.approvalGate?.approved ? `Approved (${def.approvalGate.approvedAt})` : "Pending Approval";
                } catch {
                  gateState = "Pending Approval";
                }
              }
              return `- **${w.name}** (\`${w.id}\`) — Status: ${w.status} | Trigger: ${w.triggerType} | Gate: ${gateState} | Updated: ${new Date(w.updatedAt).toLocaleDateString()}`;
            }
          )].join("\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── workflow_trigger ─────────────────────────────────────────────────────
      if (toolName === "workflow_trigger") {
        const { isWorkflowExecutionEnabled } = await import("@/lib/workflow-execution");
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
        // Daily per-user run quota guard — enforced consistently across dashboard and MCP paths
        const { checkUserRunQuota } = await import("@/lib/workflow-executor");
        const runQuota = await checkUserRunQuota(caller.userId);
        if (!runQuota.allowed) {
          return toolError(id, "RUN_QUOTA_EXCEEDED", runQuota.reason ?? "Daily workflow run quota exceeded.", 429);
        }

        // Check if a prior approval stamp was recorded (via workflow_approve or /approve REST endpoint).
        // If so, the gate has already been cleared and we can queue immediately.
        let priorApprovalGranted = false;
        if (workflow.requiresApproval) {
          try {
            const def = JSON.parse(workflow.definition) as Record<string, unknown>;
            const gate = def.approvalGate as { approved?: boolean } | undefined;
            priorApprovalGranted = gate?.approved === true;
          } catch { /* definition not parseable — treat as unapproved */ }
        }

        const runStatus = (!workflow.requiresApproval || priorApprovalGranted) ? "queued" : "awaiting_approval";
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
                  ? priorApprovalGranted
                    ? "Run queued — approval gate was pre-cleared via workflow_approve."
                    : "Run queued from the authenticated MCP caller."
                  : "Run requested from the authenticated MCP caller and awaits approval. Call workflow_approve first to clear the gate.",
              },
            },
          },
        });
        if (runStatus === "awaiting_approval") {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify({ runId: workflowRun.id, status: runStatus, nextStep: "Call workflow_approve with this workflow_id to clear the approval gate, then call workflow_trigger again." }, null, 2) }] },
          });
        }
        const dispatch = await dispatchWorkflowQueueEvent(workflowRun.id);
        if (dispatch.state !== "dispatched") {
          console.error("[mcp] workflow queue dispatch did not complete", {
            runId: workflowRun.id,
            state: dispatch.state,
            errorType: dispatch.errorType,
            runStatus: dispatch.state === "already_claimed" ? dispatch.runStatus : undefined,
          });
          const message = dispatch.state === "failed"
            ? "The execution queue rejected this run; the run was marked failed."
            : dispatch.state === "already_claimed"
              ? "Queue acknowledgement failed after a worker claimed this run. Check run status before retrying."
              : "Queue dispatch could not be confirmed. Check run status before retrying.";
          return toolError(id, "QUEUE_DISPATCH_FAILED", message, 503);
        }
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify({ runId: workflowRun.id, status: "queued" }, null, 2) }] },
        });
      }

      // ── knowledge_query ──────────────────────────────────────────────────────
      if (toolName === "knowledge_query") {
        const query = typeof args.query === "string" ? args.query.trim() : "";
        const requestedLimit = typeof args.limit === "number" && Number.isInteger(args.limit) ? args.limit : 5;
        const limit = Math.min(Math.max(requestedLimit, 1), 20);
        if (query.length < 2 || query.length > 500) {
          return toolError(id, "INVALID_INPUT", "query must be between 2 and 500 characters.", 400);
        }
        const matches = await prisma.founderKnowledgeItem.findMany({
          where: {
            ownerId: caller.userId,
            ingestionStatus: "ready",
            OR: [
              { rawContent: { contains: query, mode: "insensitive" } },
              { extractedContent: { contains: query, mode: "insensitive" } },
              { topics: { contains: query, mode: "insensitive" } },
              { sourceUrl: { contains: query, mode: "insensitive" } },
            ],
          },
          select: {
            id: true,
            sourceType: true,
            sourceUrl: true,
            rawContent: true,
            extractedContent: true,
            topics: true,
            visibility: true,
            sharedAt: true,
          },
          orderBy: { sharedAt: "desc" },
          take: limit,
        });
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{
              type: "text",
              text: JSON.stringify({
                status: "owner_private_results",
                query,
                resultCount: matches.length,
                results: matches.map((item) => ({
                  id: item.id,
                  sourceType: item.sourceType,
                  sourceUrl: item.sourceUrl,
                  content: (item.extractedContent ?? item.rawContent).slice(0, 4_000),
                  topics: parseStringList(item.topics),
                  visibility: item.visibility,
                  sharedAt: item.sharedAt.toISOString(),
                })),
              }, null, 2),
            }],
          },
        });
      }

      // ── knowledge_add ────────────────────────────────────────────────────────
      if (toolName === "knowledge_add") {
        const url = typeof args.url === "string" ? args.url.trim() : "";
        try {
          const parsedUrl = new URL(url);
          if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") throw new Error("unsupported protocol");
        } catch {
          return toolError(id, "INVALID_INPUT", "url must be a valid http or https URL.", 400);
        }
        const title = typeof args.title === "string" ? args.title.trim().slice(0, 300) : "";
        const rawTags: unknown[] = Array.isArray(args.tags) ? args.tags : [];
        const tags = rawTags
          .filter((tag): tag is string => typeof tag === "string")
          .map((tag: string) => tag.trim())
          .filter(Boolean)
          .slice(0, 20);
        const founderKnowledge = await import("@/lib/founder-knowledge");
        try {
          const item = await founderKnowledge.createFounderKnowledgeItem({
            ownerId: caller.userId,
            sourceType: "url",
            sourceUrl: url,
            rawContent: title ? `Source label: ${title}` : undefined,
            topics: tags,
            linkedSkills: [],
            visibility: "personal",
          });
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify({ id: item.id, status: "queued", visibility: "personal" }, null, 2) }] },
          });
        } catch (error) {
          if (error instanceof founderKnowledge.FounderKnowledgeConfigurationError) return toolError(id, "KNOWLEDGE_ADD_UNAVAILABLE", error.message, 503);
          console.error("[mcp] knowledge_add failed", error instanceof Error ? error.message : "unknown");
          return toolError(id, "KNOWLEDGE_ADD_FAILED", "The private knowledge item could not be queued.", 503);
        }
      }

      if (toolName === "knowledge_share") {
        const sourceType = args.source_type;
        const visibility = args.visibility ?? "personal";
        if (!["url", "video", "text"].includes(sourceType) || !["personal", "skill-enrichment", "public"].includes(visibility)) {
          return toolError(id, "INVALID_INPUT", "source_type must be url, video, or text; visibility must be personal, skill-enrichment, or public.", 400);
        }
        const topics = Array.isArray(args.topics) ? args.topics.filter((topic: unknown): topic is string => typeof topic === "string") : [];
        const linkedSkills = Array.isArray(args.linked_skills) ? args.linked_skills.filter((skill: unknown): skill is string => typeof skill === "string") : [];
        const founderKnowledge = await import("@/lib/founder-knowledge");
        try {
          const item = await founderKnowledge.createFounderKnowledgeItem({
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
          if (error instanceof founderKnowledge.FounderKnowledgeConfigurationError) return toolError(id, "KNOWLEDGE_SHARE_UNAVAILABLE", error.message, 503);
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
          const { answerQuestion } = await import("@/lib/answer-service");
          const researchBrief = await answerQuestion(question);
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  status: researchBrief.status,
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
        } catch (error: unknown) {
          const errorMessage = error instanceof Error ? error.message : "unknown";
          console.error("[mcp] research_query failed", errorMessage);
          return toolError(id, "RESEARCH_UNAVAILABLE", "The research provider could not retrieve evidence. No research brief was generated.", 503);
        }
      }

      // ── org_members ──────────────────────────────────────────────────────────
      if (toolName === "org_members") {
        if (caller.role !== "platform_owner") return toolError(id, "FORBIDDEN", "Platform owner access is required for cross-organisation membership records.", 403);
        const orgId = typeof args.org_id === "string" ? args.org_id : undefined;
        try {
          const memberships = await prisma.orgMembership.findMany({
            where: orgId ? { orgId } : undefined,
            include: { user: { select: { name: true, email: true, githubHandle: true } } },
            orderBy: { invitedAt: "desc" },
            take: 50,
          });
          const text = memberships.length === 0
            ? "No members found for this organisation."
            : ["# Organisation Members", "", ...memberships.map(
              (m) => `- **${m.user?.name ?? m.user?.email ?? "Unknown"}** (${m.user?.githubHandle ? `@${m.user.githubHandle}` : m.user?.email}) — Role: ${m.role} | Joined: ${new Date(m.invitedAt).toLocaleDateString()}`
            )].join("\n");
          return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
        } catch (error) {
          console.error("[mcp] organisation members query failed", { errorType: error instanceof Error ? error.name : "unknown" });
          return toolError(id, "ORG_MEMBERS_UNAVAILABLE", "Organisation membership data could not be loaded.", 503, requestId);
        }
      }

      // ── decision_log ─────────────────────────────────────────────────────────
      if (toolName === "decision_log") {
        if (caller.role !== "platform_owner") return toolError(id, "FORBIDDEN", "Platform owner access is required for platform-wide decision records.", 403);
        const limit = typeof args.limit === "number" ? Math.min(args.limit, 50) : 10;
        const decisions = await prisma.decisionRecord.findMany({
          where: {
            idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } },
            ...(args.type ? { type: args.type } : {}),
          },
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

      // ── Advanced Decision Accountability Tools ────────────────────────────────

      // ── boardroom_submit ──────────────────────────────────────────────────────
      if (toolName === "boardroom_submit") {
        const context = args.context;
        const aiRecommendation = args.ai_recommendation;
        const aiReasoning = args.ai_reasoning;
        const aiConfidence = args.ai_confidence || "MEDIUM";
        const evidenceCited = Array.isArray(args.evidence_cited) ? args.evidence_cited : [];
        const warningsIssued = Array.isArray(args.warnings_issued) ? args.warnings_issued : [];
        const decisionType = args.type || "ROADMAP_CHANGE";

        if (!context || context.length < 10) {
          return toolError(id, "INVALID_PARAMS", "Decision context must be at least 10 characters.");
        }
        if (!aiRecommendation || !["APPROVE", "REJECT", "DEFER"].includes(aiRecommendation)) {
          return toolError(id, "INVALID_PARAMS", "ai_recommendation must be APPROVE, REJECT, or DEFER.");
        }
        if (!aiReasoning || aiReasoning.length < 20) {
          return toolError(id, "INVALID_PARAMS", "ai_reasoning must be at least 20 characters.");
        }

        try {
          const { createDecisionRecordSchema, deriveAccountabilityTriggers, isHumanDecisionAligned } = await import("@/lib/decision-accountability");

          const idempotencyKey = `mcp-decision-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

          const decisionData = {
            idempotencyKey,
            type: decisionType,
            context,
            aiModel: "mcp-agent-submitted",
            aiRecommendation,
            aiReasoning,
            aiConfidence,
            aiEvidenceCited: JSON.stringify(evidenceCited),
            aiWarningsIssued: JSON.stringify(warningsIssued),
            humanDecision: args.human_decision || "PENDING",
            humanStatedReason: args.human_reason || undefined,
            humanDecisionConfidence: args.human_confidence || "MEDIUM",
            humanOutcomePrediction: args.outcome_prediction || undefined,
            humanDecidedById: caller.userId,
            alignedWithAi: args.human_decision ? isHumanDecisionAligned(aiRecommendation, args.human_decision) : false,
          };

          const decision = await prisma.decisionRecord.create({
            data: decisionData,
          });

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  decision_id: decision.id,
                  idempotency_key: idempotencyKey,
                  type: decisionType,
                  ai_recommendation: aiRecommendation,
                  human_decision: decision.humanDecision,
                  aligned: decision.alignedWithAi,
                  recorded_at: decision.createdAt.toISOString(),
                  message: "Decision recorded in Accountability Ledger. Submit outcome after resolution using decision_outcome.",
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          console.error("[mcp] boardroom_submit failed", error);
          return toolError(id, "DECISION_SUBMISSION_FAILED", "Failed to submit decision to accountability ledger.", 500, requestId);
        }
      }

      // ── decision_outcome ──────────────────────────────────────────────────────
      if (toolName === "decision_outcome") {
        const decisionId = args.decision_id;
        const aiCorrect = args.ai_was_correct;
        const humanCorrect = args.human_was_correct;
        const outcomeDescription = args.outcome_description;
        const learned = args.lessons_learned || "";

        if (!decisionId) {
          return toolError(id, "INVALID_PARAMS", "decision_id is required.");
        }
        if (typeof aiCorrect !== "boolean" || typeof humanCorrect !== "boolean") {
          return toolError(id, "INVALID_PARAMS", "ai_was_correct and human_was_correct must be boolean.");
        }
        if (!outcomeDescription || outcomeDescription.length < 10) {
          return toolError(id, "INVALID_PARAMS", "outcome_description must be at least 10 characters.");
        }

        try {
          const outcomeRecordedAt = new Date();
          const updated = await prisma.$transaction(async (tx) => {
            return await tx.decisionRecord.updateMany({
              where: { id: decisionId, outcomeRecordedAt: null, humanDecidedById: caller.userId },
              data: {
                outcomeRecordedAt,
                outcomeAiWasCorrect: aiCorrect,
                outcomeHumanWasCorrect: humanCorrect,
                outcomeDescription,
                outcomeLearned: learned,
              },
            });
          });

          if (updated.count === 0) {
            return toolError(id, "OUTCOME_ALREADY_RECORDED", "Outcome already recorded for this decision or decision not found.", 409);
          }

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  decision_id: decisionId,
                  outcome_recorded: true,
                  ai_was_correct: aiCorrect,
                  human_was_correct: humanCorrect,
                  recorded_at: outcomeRecordedAt.toISOString(),
                  message: "Outcome recorded. Alignment calibration updated.",
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          console.error("[mcp] decision_outcome failed", error);
          return toolError(id, "OUTCOME_RECORDING_FAILED", "Failed to record decision outcome.", 500, requestId);
        }
      }

      // ── alignment_calibration ─────────────────────────────────────────────────
      if (toolName === "alignment_calibration") {
        try {
          const [total, aligned, withOutcome, aiCorrect, humanCorrect] = await Promise.all([
            prisma.decisionRecord.count({
              where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } },
            }),
            prisma.decisionRecord.count({
              where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, alignedWithAi: true },
            }),
            prisma.decisionRecord.count({
              where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, outcomeRecordedAt: { not: null } },
            }),
            prisma.decisionRecord.count({
              where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, outcomeAiWasCorrect: true },
            }),
            prisma.decisionRecord.count({
              where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, outcomeHumanWasCorrect: true },
            }),
          ]);

          const alignmentRate = total > 0 ? ((aligned / total) * 100).toFixed(1) : "N/A";
          const aiAccuracy = withOutcome > 0 ? ((aiCorrect / withOutcome) * 100).toFixed(1) : "N/A";
          const humanAccuracy = withOutcome > 0 ? ((humanCorrect / withOutcome) * 100).toFixed(1) : "N/A";

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  total_decisions: total,
                  aligned_decisions: aligned,
                  alignment_rate: `${alignmentRate}%`,
                  decisions_with_outcome: withOutcome,
                  ai_accuracy: `${aiAccuracy}%`,
                  human_accuracy: `${humanAccuracy}%`,
                  ai_correct_count: aiCorrect,
                  human_correct_count: humanCorrect,
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          console.error("[mcp] alignment_calibration failed", error);
          return toolError(id, "CALIBRATION_FAILED", "Failed to compute alignment calibration.", 500, requestId);
        }
      }

      // ── provenance_verify ─────────────────────────────────────────────────────
      if (toolName === "provenance_verify") {
        const skillName = args.skill_name;
        const expectedSha256 = args.expected_sha256;

        if (!skillName) {
          return toolError(id, "INVALID_PARAMS", "skill_name is required.");
        }

        try {
          const { loadVerifiedSkillArtifact } = await import("@/lib/skill-reader");
          const artifact = await loadVerifiedSkillArtifact(skillName);

          if (!artifact) {
            return toolError(id, "SKILL_NOT_FOUND", `Skill '${skillName}' not found or failed provenance check.`, 404);
          }

          const match = expectedSha256 ? artifact.sha256 === expectedSha256 : null;

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  skill_name: skillName,
                  sha256_fingerprint: artifact.sha256,
                  content_length: artifact.skill.content?.length || 0,
                  verification: expectedSha256 ? (match ? "MATCH" : "MISMATCH") : "NOT_VERIFIED",
                  expected: expectedSha256 || null,
                  message: match === false
                    ? "⚠️ PROVENANCE MISMATCH: Artifact content differs from expected fingerprint."
                    : "✅ Cryptographic provenance verified.",
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          console.error("[mcp] provenance_verify failed", error);
          return toolError(id, "PROVENANCE_VERIFICATION_FAILED", "Failed to verify cryptographic provenance.", 500, requestId);
        }
      }

      // ── audit_log ────────────────────────────────────────────────────────────
      if (toolName === "audit_log") {
        if (caller.role !== "platform_owner") return toolError(id, "FORBIDDEN", "Platform owner access is required for privileged audit records.", 403);
        const limit = typeof args.limit === "number" ? Math.min(args.limit, 50) : 10;
        const filter = typeof args.action_filter === "string" ? args.action_filter : undefined;
        try {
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
        } catch (error) {
          console.error("[mcp] audit log query failed", { errorType: error instanceof Error ? error.name : "unknown" });
          return toolError(id, "AUDIT_LOG_UNAVAILABLE", "The administrative audit log could not be loaded.", 503, requestId);
        }
      }

      // ── Agent Management Tools ───────────────────────────────────────────────

      // ── create_agent ──────────────────────────────────────────────────────────
      if (toolName === "create_agent") {
        const seatCode = args.seat_code;
        const skillName = args.skill_name;
        const config = args.config;
        if (typeof seatCode !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/.test(seatCode)) {
          return toolError(id, "INVALID_PARAMS", "seat_code must be 3-64 characters using letters, numbers, dots, underscores, or hyphens.");
        }
        if (typeof skillName !== "string" || !skillName.trim()) {
          return toolError(id, "INVALID_PARAMS", "skill_name is required.");
        }
        if (config !== undefined && (!config || typeof config !== "object" || Array.isArray(config))) {
          return toolError(id, "INVALID_PARAMS", "config must be a JSON object.");
        }

        try {
          const skills = await getAllSkills();
          const skill = skills.find((item) => item.skillName === skillName);
          if (!skill) return toolError(id, "SKILL_NOT_FOUND", `Skill '${skillName}' is not available in the registry.`, 404);

          const agent = await createAgentSeat({
            userId: caller.userId,
            seatCode,
            skillName: skill.skillName,
            config: config as Record<string, unknown> | undefined,
          });

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  agent_id: agent.id,
                  seat_code: agent.seatCode,
                  skill_name: agent.skillName,
                  status: "created",
                  created_at: agent.createdAt.toISOString(),
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          if (error instanceof AgentCoordinatorError && error.code === "SEAT_CODE_EXISTS") {
            return toolError(id, error.code, error.message, 409);
          }
          console.error("[mcp] create_agent failed", error);
          return toolError(id, "AGENT_CREATION_FAILED", "Failed to create agent seat.", 500, requestId);
        }
      }

      // ── list_agents ───────────────────────────────────────────────────────────
      if (toolName === "list_agents") {
        try {
          const agents = await listAgentSeats(caller.userId);

          const text = agents.length === 0
            ? "No agents found. Create one with create_agent."
            : JSON.stringify(agents.map((agent) => ({
              agent_id: agent.id,
              seat_code: agent.seatCode,
              skill_name: agent.skillName,
              last_execution_status: agent.lastExecutionStatus,
              last_execution_at: agent.lastExecutionAt?.toISOString() ?? null,
              total_executions: agent.executionCount,
              created_at: agent.createdAt.toISOString(),
            })), null, 2);

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text }] },
          });
        } catch (error) {
          console.error("[mcp] list_agents failed", error);
          return toolError(id, "AGENT_LIST_FAILED", "Failed to list agents.", 500, requestId);
        }
      }

      // ── execute_agent ─────────────────────────────────────────────────────────
      if (toolName === "execute_agent") {
        const agentId = args.agent_id;
        const input = args.input ?? {};

        if (typeof agentId !== "string" || !agentId) {
          return toolError(id, "INVALID_PARAMS", "agent_id is required.");
        }
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          return toolError(id, "INVALID_PARAMS", "input must be a JSON object.");
        }

        try {
          const execution = await startExecution({
            agentId,
            userId: caller.userId,
            input: input as Record<string, unknown>,
          });

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  execution_id: execution.id,
                  agent_id: agentId,
                  status: execution.status,
                  started_at: execution.startedAt.toISOString(),
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          console.error("[mcp] execute_agent failed", error);
          return toolError(id, "AGENT_EXECUTION_FAILED", "Failed to execute agent.", 500, requestId);
        }
      }

      // ── get_agent_status ──────────────────────────────────────────────────────
      if (toolName === "get_agent_status") {
        const executionId = args.execution_id;

        if (typeof executionId !== "string" || !executionId) {
          return toolError(id, "INVALID_PARAMS", "execution_id is required.");
        }

        try {
          const execution = await getExecutionStatus(executionId, caller.userId);

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  execution_id: execution.id,
                  agent_seat_code: execution.agentSeatCode,
                  skill_name: execution.skillName,
                  status: execution.status,
                  started_at: execution.startedAt.toISOString(),
                  finished_at: execution.completedAt?.toISOString() ?? null,
                  paused_reason: execution.pausedReason?.slice(0, 160) ?? null,
                  metadata: sanitizeAgentExecutionMetadata(execution.metadata),
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          if (error instanceof AgentCoordinatorError && error.code === "EXECUTION_NOT_FOUND") {
            return toolError(id, error.code, error.message, 404);
          }
          console.error("[mcp] get_agent_status failed", error);
          return toolError(id, "STATUS_CHECK_FAILED", "Failed to get agent status.", 500, requestId);
        }
      }

      // ── get_agent_logs ────────────────────────────────────────────────────────
      if (toolName === "get_agent_logs") {
        const executionId = args.execution_id;
        const includeFullOutput = args.include_full_output === true;

        if (typeof executionId !== "string" || !executionId) {
          return toolError(id, "INVALID_PARAMS", "execution_id is required.");
        }

        try {
          const execution = await getExecutionStatus(executionId, caller.userId);

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  execution_id: executionId,
                  logs: sanitizeAgentExecutionLogs(execution.logs),
                  output_available: execution.output !== null,
                  ...(includeFullOutput ? { output: execution.output } : {}),
                  metadata: sanitizeAgentExecutionMetadata(execution.metadata),
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          if (error instanceof AgentCoordinatorError && error.code === "EXECUTION_NOT_FOUND") {
            return toolError(id, error.code, error.message, 404);
          }
          console.error("[mcp] get_agent_logs failed", error);
          return toolError(id, "LOGS_FETCH_FAILED", "Failed to get agent logs.", 500, requestId);
        }
      }

      // ── pause_agent ───────────────────────────────────────────────────────────
      if (toolName === "pause_agent") {
        const executionId = args.execution_id;

        if (typeof executionId !== "string" || !executionId) {
          return toolError(id, "INVALID_PARAMS", "execution_id is required.");
        }

        try {
          const execution = await pauseExecution(
            executionId,
            caller.userId,
            typeof args.reason === "string" ? args.reason : undefined,
          );

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  execution_id: execution.id,
                  agent_id: execution.agentId,
                  status: execution.status,
                  pause_effective_after: "current_model_provider_call",
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          if (error instanceof AgentCoordinatorError) {
            const status = error.code === "EXECUTION_NOT_FOUND" ? 404 : 409;
            return toolError(id, error.code, error.message, status);
          }
          console.error("[mcp] pause_agent failed", error);
          return toolError(id, "PAUSE_FAILED", "Failed to pause agent execution.", 500, requestId);
        }
      }

      // ── resume_agent ──────────────────────────────────────────────────────────
      if (toolName === "resume_agent") {
        const executionId = args.execution_id;

        if (typeof executionId !== "string" || !executionId) {
          return toolError(id, "INVALID_PARAMS", "execution_id is required.");
        }

        try {
          const execution = await resumeExecution(executionId, caller.userId);

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  execution_id: execution.id,
                  status: execution.status,
                  restart_mode: "original_input",
                  checkpoint_restored: false,
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          if (error instanceof AgentCoordinatorError) {
            const status = error.code === "EXECUTION_NOT_FOUND" ? 404 : 409;
            return toolError(id, error.code, error.message, status);
          }
          console.error("[mcp] resume_agent failed", error);
          return toolError(id, "RESUME_FAILED", "Failed to resume agent execution.", 500, requestId);
        }
      }

      // ── terminate_agent ───────────────────────────────────────────────────────
      if (toolName === "terminate_agent") {
        const executionId = args.execution_id;

        if (typeof executionId !== "string" || !executionId) {
          return toolError(id, "INVALID_PARAMS", "execution_id is required.");
        }

        try {
          const execution = await terminateExecution(
            executionId,
            caller.userId,
            typeof args.reason === "string" ? args.reason : undefined,
          );

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({ execution_id: execution.id, status: execution.status }, null, 2),
              }],
            },
          });
        } catch (error) {
          if (error instanceof AgentCoordinatorError) {
            const status = error.code === "EXECUTION_NOT_FOUND" ? 404 : 409;
            return toolError(id, error.code, error.message, status);
          }
          console.error("[mcp] terminate_agent failed", error);
          return toolError(id, "TERMINATE_FAILED", "Failed to terminate agent execution.", 500, requestId);
        }
      }

      // ── skill_version_history ────────────────────────────────────────────────
      if (toolName === "skill_version_history") {
        const skillName = args.skill_name || args.skillName;
        if (!skillName) return toolError(id, "INVALID_PARAMS", "skill_name is required.");

        const skill = await prisma.skill.findFirst({
          where: {
            OR: [
              { skillName },
              { skillName: skillName.replace(/-/g, "_") },
              { skillName: skillName.replace(/_/g, "-") },
            ],
          },
        });

        if (!skill) {
          return toolError(id, "NOT_FOUND", `Skill '${skillName}' not found in registry.`);
        }

        const contributions = await prisma.contribution.findMany({
          where: { skillName: skill.skillName },
          orderBy: { createdAt: "desc" },
          take: 20,
          include: {
            user: { select: { githubHandle: true, name: true } },
          },
        });

        const normalizedPath = (skill.filePath || "")
          .replace(/^(?:\.\.[/\\])+/, "")
          .replace(/\\/g, "/");

        const historyLines = [
          `# Version History & Provenance: ${skill.displayName}`,
          `- **Current Version:** v${skill.version}`,
          `- **Status:** ${skill.status}`,
          `- **Tier:** Tier ${skill.tier}`,
          `- **Access Level:** ${skill.accessLevel}`,
          `- **Registry Path:** \`${normalizedPath}\``,
          `- **Last Synchronized:** ${skill.updatedAt.toISOString()}`,
          "",
          "## Contribution & Review Ledger",
        ];

        if (contributions.length === 0) {
          historyLines.push("No external community contributions recorded. Maintained via canonical genesis registry.");
        } else {
          for (const c of contributions) {
            const author = c.user?.githubHandle ? `@${c.user.githubHandle}` : c.user?.name || "Anonymous";
            const date = new Date(c.createdAt).toLocaleDateString("en-GB");
            historyLines.push(`- **${date}** [${c.type.toUpperCase()}] status: \`${c.status}\` by ${author}${c.reviewNotes ? ` — "${c.reviewNotes}"` : ""}`);
          }
        }

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: historyLines.join("\n") }],
          },
        });
      }

      // ── memory_search ────────────────────────────────────────────────────────
      if (toolName === "memory_search") {
        // Memory is owner-scoped. Even seeded records can include internal
        // operational context, so discovery callers must not enumerate it.
        if (!caller) {
          return toolError(id, "AUTH_REQUIRED", "Authentication is required to search caller-scoped memory.", 401);
        }
        const query = typeof args.query === "string" ? args.query.trim() : "";
        if (!query) return toolError(id, "INVALID_PARAMS", "query is required.");
        const category = typeof args.category === "string" ? args.category.trim() : undefined;
        const limit = Math.min(50, Math.max(1, Number(args.limit) || 10));

        const records = await prisma.memoryRecord.findMany({
          where: {
            AND: [
              { OR: [{ userId: caller.userId }, { userId: null }, { isSeeded: true }] },
              ...(category ? [{ category }] : []),
              {
                OR: [
                  { title: { contains: query, mode: "insensitive" } },
                  { content: { contains: query, mode: "insensitive" } },
                  { authorSkill: { contains: query, mode: "insensitive" } },
                ],
              },
            ],
          },
          orderBy: { timestamp: "desc" },
          take: limit,
        });

        const output = [
          `# Memory Records matching "${query}" (${records.length} found)`,
          ...records.map((r, i) =>
            `### ${i + 1}. ${r.title} [${r.category.toUpperCase()}]\n` +
            `- **Author:** ${r.authorSkill || "System"}\n` +
            `- **Tags:** ${r.tags.join(", ") || "none"}\n` +
            `- **Recorded:** ${r.timestamp.toISOString()}\n\n` +
            `${r.content.slice(0, 400)}${r.content.length > 400 ? "…" : ""}`
          ),
        ].join("\n\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: output }],
          },
        });
      }

      // ── deployment_validate ──────────────────────────────────────────────────
      if (toolName === "deployment_validate") {
        const constitution = args.constitution as unknown as DeploymentConstitution;
        if (!constitution || typeof constitution !== "object") {
          return toolError(id, "INVALID_PARAMS", "constitution object is required.");
        }

        const report = validateDeploymentConstitution(constitution);

        const summary = [
          `# Deployment Constitution Validation (DCS v1.1)`,
          `- **Verdict:** ${report.verdict}`,
          `- **Certifiable:** ${report.certifiable ? "YES" : "NO"}`,
          "",
          "## Gate Check Results",
          ...report.gates.map((g) => `- [${g.result}] **${g.gateId}** (${g.name})${g.reason ? `: ${g.reason}` : ""}`),
        ];

        if (report.failedGates.length > 0) {
          summary.push("", `## Failed Gates: ${report.failedGates.join(", ")}`);
        }
        if (report.inconclusiveGates.length > 0) {
          summary.push("", `## Inconclusive Gates: ${report.inconclusiveGates.join(", ")}`);
        }

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: summary.join("\n") }],
          },
        });
      }

      // ── system_health ────────────────────────────────────────────────────────
      // P1-FIX: system_health must reflect actual tool reachability, not just DB connectivity.
      // A health check that passes while activate_skill returns 401 is a false positive.
      // This now reports: authentication status, effective tool access tier, and DB state.
      if (toolName === "system_health") {
        try {
          await prisma.$queryRaw`SELECT 1`;
          const isAdmin = caller?.role === "admin" || caller?.role === "platform_owner";
          const isAuthenticated = !!caller;

          const [skillsCount, memoryCount] = await Promise.all([
            prisma.skill.count().catch(() => 0),
            prisma.memoryRecord.count().catch(() => 0),
          ]);

          // Activation uses immutable registry artifacts for content and database rows
          // only for policy metadata. Probe both dependencies, not a mutable content
          // column that can make health green while every activation serves stale text.
          const [registrySkills, policyRows, activationCanary, connectorCatalog] = await Promise.all([
            getAllSkills(),
            prisma.skill.findMany({
              where: { featureFlag: true, status: { not: "deprecated" } },
              select: { skillName: true },
            }),
            checkActivationCanary(),
            prisma.connector.count().then(() => "ok" as const).catch(() => "down" as const),
          ]);
          const policyNames = new Set(policyRows.flatMap((row) => [
            row.skillName,
            row.skillName.replace(/-/g, "_"),
            row.skillName.replace(/_/g, "-"),
          ]));
          const unloadableSkills = registrySkills.filter((skill) => skill.content.trim().length < 100);
          const skillsWithoutPolicy = registrySkills.filter((skill) => !policyNames.has(skill.skillName) && !policyNames.has(skill.slug));
          const registryReady = registrySkills.length > 0 && unloadableSkills.length === 0;
          const activationReady = registryReady && activationCanary.status === "ok" && skillsWithoutPolicy.length === 0;
          const capabilityStatus = (ok: boolean): "ok" | "degraded" | "down" => ok ? "ok" : "down";
          const researchStatus = process.env.TAVILY_API_KEY ? "ok" : "degraded";
          const validationStatus = registryReady ? "ok" : "down";

          // Derive real platform status
          const platformStatus = activationReady && isAuthenticated
            ? "Operational"
            : !activationReady
              ? "Degraded — registry artifact or entitlement metadata probe failed; some activate_skill calls cannot be trusted"
              : "Partial — activate_skill requires authentication";

          const toolsAvailable = isAuthenticated
            ? `${MCP_TOOLS.length} active runtime tools (all tools accessible)`
            : `${MCP_TOOLS.length} active runtime tools; discovery tools are public while activate_skill and write tools require authentication`;

          const healthReport = [
            "# SkillOS Labs Inc Platform Health",
            `- **Status:** ${platformStatus}`,
            `- **Database:** Connected (Neon PostgreSQL)`,
            `- **Entitlement Metadata Probe:** ${skillsWithoutPolicy.length === 0 ? `✅ PASS (${registrySkills.length} registry artifacts have entitlement metadata)` : `❌ FAIL — ${skillsWithoutPolicy.length} artifact(s) lack entitlement metadata`}`,
            `- **Activation Canary:** ${activationCanary.status === "ok" ? "✅ PASS" : "❌ FAIL"} — ${activationCanary.message}`,
            `- **Capabilities:** ${JSON.stringify({
              registry_read: { status: capabilityStatus(registryReady), lastChecked: new Date().toISOString() },
              activation: { status: capabilityStatus(activationReady), lastChecked: activationCanary.checkedAt },
              research: { status: researchStatus, lastChecked: new Date().toISOString() },
              validation: { status: validationStatus, lastChecked: new Date().toISOString() },
              connectors: { status: connectorCatalog, lastChecked: new Date().toISOString(), evidence: "catalog_read_only" },
            })}`,
            `- **Authentication:** ${isAuthenticated ? `✅ Authenticated (role: ${caller.role}, plan: ${caller.plan})` : "🔒 Unauthenticated — activate_skill and all write tools are unavailable"}`,
            `- **Timestamp:** ${new Date().toISOString()}`,
            `- **Runtime Tools:** ${toolsAvailable}`,
            ...(isAdmin
              ? [
                `- **Registered Skills:** ${skillsCount}`,
                `- **Stored Memories:** ${memoryCount}`,
              ]
              : []),
            ...(!isAuthenticated
              ? [
                "",
                "## How to Authenticate",
                "1. Go to https://founderskillos.xyz/dashboard/keys to generate an API key",
                "2. Add it to your MCP client config: `Authorization: Bearer <your-api-key>`",
                "3. Or download the pre-configured MCP config at: https://founderskillos.xyz/api/mcp/config?client=claude",
              ]
              : []),
          ].join("\n");

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: healthReport }],
            },
          });
        } catch {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [
                {
                  type: "text",
                  text: "# SkillOS Labs Inc Platform Health\n- **Status:** Degraded\n- **Database:** Disconnected or unreachable\n- **Timestamp:** " + new Date().toISOString(),
                },
              ],
              isError: true,
            },
          });
        }
      }

      // ── get_skill_routing (PUBLIC DISCOVERY) ─────────────────────────────────
      // F3-FIX: Dynamic keyword & domain routing with verified database slugs,
      // explicit AMBIGUOUS handling, and NO_MATCH state (no manufactured software_architect fallback).
      if (toolName === "get_skill_routing") {
        const query = typeof args.query === "string" ? args.query.trim() : "";
        if (!query) {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: "# SkillOS Labs Inc Skill Routing\n- **Status:** `INVALID_INPUT`\n- **Message:** Please provide a `query` string describing your task or domain.",
              }],
            },
          });
        }

        const qLower = query.toLowerCase();

        // 1. Generic / ambiguous queries detection
        const genericPatterns = [
          /^help(\s+me)?(\s+with\s+(my\s+)?project)?$/i,
          /^build\s+(an?\s+)?(app|project|website|system)$/i,
          /^(i\s+need\s+)?help(\s+please)?$/i,
          /^(what\s+can\s+you\s+do|how\s+to\s+use|where\s+to\s+start|hello|hi|hey)$/i,
          /^(help\s+me\s+)?build\s+an?\s+app$/i,
          /^what\s+(can|do)\s+you/i,
        ];
        const isAmbiguous = genericPatterns.some((p) => p.test(qLower));

        if (isAmbiguous) {
          const text = [
            "# SkillOS Labs Inc Skill Routing",
            "- **Status:** `AMBIGUOUS`",
            "- **Guidance:** Your query is too general to route to a single specialist.",
            "- **Clarification Question:** What specific domain, framework, or compliance standard are you working with?",
            "",
            "### Recommended Entrypoints for Architecture & Scoping:",
            "- `software_architect` (Tier 0) — System architecture, distributed boundaries, and component design",
            "- `systems_thinking` (Tier 0) — Socio-technical complexity, leverage points, and tradeoff analysis",
            "- `codebase_audit_before_build` (Tier 0) — Pre-build inspection protocol and security sanity check",
            "",
            "Include your vertical or tech stack (e.g. Next.js, Postgres, Kenya DPA compliance, Paystack payments, Docker) to route directly to a specialist.",
          ].join("\n");

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text }] },
          });
        }

        // 2. Fetch active skills from registry to guarantee recommended slugs exist
        let allSkills: Array<{ skillName: string; displayName: string; domain: string; tier: number; verticalTags: string | null }> = [];
        if (process.env.DATABASE_URL) {
          try {
            allSkills = await prisma.skill.findMany({
              where: { featureFlag: true, status: { not: "deprecated" } },
              select: { skillName: true, displayName: true, domain: true, tier: true, verticalTags: true },
            });
          } catch {
            allSkills = [];
          }
        }
        let activeSkills = allSkills.filter((s) => !s.skillName.startsWith("__") && !s.skillName.endsWith("__"));
        if (activeSkills.length === 0) {
          const fsSkills = await getAllSkills();
          activeSkills = fsSkills
            .filter((s) => s.status !== "deprecated" && !s.skillName.startsWith("__") && !s.skillName.endsWith("__"))
            .map((s) => ({
              skillName: s.skillName,
              displayName: s.displayName,
              domain: s.domain,
              tier: s.tier,
              verticalTags: [s.vertical, ...(s.tags || [])].filter(Boolean).join(", "),
            }));
        }

        // Domain synonym & keyword mapping
        const domainSynonyms: Record<string, string[]> = {
          "legal_specialist": ["kenya dpa", "dpa", "gdpr", "cookie", "consent", "privacy", "compliance", "regulation", "statute", "contract", "legal", "terms of service", "lease agreement", "lease", "agreement", "tenant", "landlord", "nda"],
          // Routing fix R1: added "injection", "sql injection", "xss", "csrf", "rce" so security-framed SQL queries
          // (e.g. "SQL injection prevention") score higher here than in postgresql_specialist.
          "cybersecurity-specialist": ["security", "vulnerability", "cve", "threat", "auth", "oauth", "penetration", "exfiltration", "exploit", "attack", "firewall", "audit", "injection", "sql injection", "xss", "csrf", "rce", "insecure", "owasp", "zero-day", "threat model"],
          "security_principles": ["security principles", "threat modeling", "least privilege", "defense in depth", "crypto", "secure coding"],
          "fintech-specialist": ["paystack", "stripe", "m-pesa", "mpesa", "payment", "banking", "transaction", "fintech", "daraja", "pci", "settlement", "sacco", "cbk", "covenant", "lending", "microfinance", "credit union"],
          "financial-due-diligence": ["due diligence", "valuation", "balance sheet", "ebitda", "cap table", "financial audit", "irr"],
          "nextjs_expert": ["nextjs", "next.js", "middleware", "app router", "pages router", "ssr", "server components", "rsc", "vercel"],
          "react_expert": ["react", "jsx", "hooks", "usestate", "useeffect", "frontend component"],
          "mobile_specialist": ["mobile", "react native", "flutter", "ios", "android", "expo", "swift", "kotlin", "app store", "play store", "mobile app", "learning app"],
          // Routing fix R1: removed bare "sql" — it was too greedy and hijacked security queries like
          // "SQL injection prevention". Replaced with more specific postgres-context terms.
          "postgresql_specialist": ["postgres", "postgresql", "psql", "pg_", "migration", "indexing", "acid", "query optimization", "explain analyze", "vacuum", "pg_stat"],
          "database_specialist": ["database", "schema", "nosql", "prisma", "orm", "relational", "sql schema"],
          "frontend_specialist": ["frontend", "ui", "css", "html", "tailwind", "styling", "layout", "web design"],
          "backend_specialist": ["backend", "api", "rest", "rpc", "graphql", "server", "microservice"],
          "docker_specialist": ["docker", "container", "dockerfile", "docker-compose", "image build"],
          "devops_specialist": ["devops", "kubernetes", "k8s", "ci/cd", "pipeline", "infrastructure", "terraform", "sre", "ci cd", "continuous integration", "deployment"],
          "hallucination_guard": ["hallucination", "ai safety", "grounding", "fact check", "verifiable", "claim verification", "eval suite", "evals", "eval", "hallucination eval"],
          "healthcare-specialist": ["healthcare", "clinical", "medical", "hipaa", "patient", "ehr", "telemedicine", "patient discharge", "discharge"],
          "agriculture_specialist": ["agriculture", "farming", "crop", "irrigation", "soil", "agritech", "maize", "harvest", "nakuru", "agronomy"],
          "real_estate_specialist": ["real estate", "property", "tenancy", "mortgage", "housing", "land", "lease agreement", "rent", "landlord"],
          // Routing fix R2: added last-mile/delivery/fleet/dispatch keywords missing from logistics
          "logistics_specialist": ["logistics", "supply chain", "inventory", "freight", "warehouse", "shipping", "last mile", "last-mile", "delivery", "fleet", "dispatch", "fulfillment", "fulfilment", "courier", "tracking", "3pl", "cargo", "transport", "mombasa-kampala", "mombasa port", "freight corridor", "northern corridor", "haulage"],
          "retail_specialist": ["retail", "ecommerce", "e-commerce", "checkout", "cart", "inventory"],
          "media_specialist": ["media", "entertainment", "copyright", "streaming", "drm", "digital rights"],
          "energy_specialist": ["energy", "power", "grid", "solar", "utilities", "electricity", "mini-grid", "minigrid", "renewable", "photovoltaic", "forecasting"],
          "education_specialist": ["education", "edtech", "learning", "curriculum", "student", "pedagogy"],
          "government_specialist": ["government", "civic", "public sector", "procurement", "municipality", "portal compliance", "county government", "county"],
          "manufacturing_specialist": ["manufacturing", "industrial", "iot", "factory", "assembly"],
          "data_science_specialist": ["data science", "analytics", "pandas", "data pipeline", "statistics"],
          "ml_ai_specialist": ["machine learning", "deep learning", "neural network", "fine-tuning", "rag", "embedding"],
          "agentic_workflow_specialist": ["agentic", "agent workflow", "multi-agent", "autonomous agent"],
          "software_architect": ["software architect", "system architecture", "scalability", "distributed system", "clean architecture", "microservices", "microservice", "service-oriented", "soa", "design patterns", "scalable", "architecture"],
          "systems_thinking": ["systems thinking", "feedback loop", "complex system", "tradeoff"],
        };

        const scoredCandidates: Array<{ skillName: string; displayName: string; tier: number; domain: string; score: number; terms: string[] }> = [];

        for (const skill of activeSkills) {
          let score = 0;
          const matchedTerms: string[] = [];
          const sName = skill.skillName.toLowerCase();
          const sDom = skill.domain.toLowerCase();

          if (qLower.includes(sName) || qLower.includes(sName.replace(/[-_]/g, " "))) {
            score += 40;
            matchedTerms.push(skill.skillName);
          }
          if (qLower.includes(sDom)) {
            score += 25;
            matchedTerms.push(skill.domain);
          }

          const keywords = domainSynonyms[skill.skillName] || [];
          for (const kw of keywords) {
            // Use word-boundary matching for single-word keywords to avoid cross-domain
            // partial matches (e.g. "arch" inside "search" matching software_architect).
            const kwRegex = kw.includes(" ")
              ? new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
              : new RegExp(`(?<![a-z0-9_-])${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9_-])`, "i");
            if (kwRegex.test(qLower)) {
              // Longer, multi-word matches carry higher weight than short single words
              const weight = kw.includes(" ") ? 30 : 20;
              score += weight;
              matchedTerms.push(kw);
            }
          }

          if (skill.verticalTags) {
            const tags = skill.verticalTags.toLowerCase().split(",").map((t) => t.trim());
            for (const tag of tags) {
              if (tag && qLower.includes(tag)) {
                score += 15;
                matchedTerms.push(tag);
              }
            }
          }

          if (score > 0) {
            scoredCandidates.push({
              skillName: skill.skillName,
              displayName: skill.displayName,
              tier: skill.tier,
              domain: skill.domain,
              score: Math.min(100, score),
              terms: [...new Set(matchedTerms)],
            });
          }
        }

        scoredCandidates.sort((a, b) => b.score - a.score);

        // 3. Out of domain check (NO_MATCH)
        if (scoredCandidates.length === 0) {
          const text = [
            "# SkillOS Labs Inc Skill Routing",
            "- **Status:** `NO_MATCH`",
            "- **Verdict:** No matching governed skill found in registry.",
            "- **Explanation:** The SkillOS Labs Inc registry specializes in software architecture, security, compliance, financial technology, AI governance, and mission-critical engineering verticals.",
            "- **Next Steps:** Call `list_skills` to view all 54 active governed skills, or rephrase with technical/domain terms.",
          ].join("\n");

          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text }] },
          });
        }

        const top = scoredCandidates[0];
        const alternates = scoredCandidates.slice(1, 4);

        const text = [
          "# SkillOS Labs Inc Routing Recommendation",
          `- **Recommended Skill:** \`${top.skillName}\` (${top.displayName})`,
          `- **Tier:** Tier ${top.tier} [${top.domain}]`,
          `- **Match Confidence Score:** ${top.score}`,
          `- **Rationale:** Matched domain indicators: ${top.terms.join(", ")}.`,
          "",
          ...(alternates.length > 0
            ? [
              "### Alternate Specialists:",
              ...alternates.map((a) => `- \`${a.skillName}\` (${a.displayName}, Tier ${a.tier}) — Score: ${a.score}`),
              "",
            ]
            : []),
          `To inspect this skill's SDS specification and failure modes, call: \`get_skill_info(skill_name: "${top.skillName}")\`.`,
        ].join("\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text }] },
        });
      }

      // P0-FIX / P3-FIX: Actionable auth gate with resolution path.
      if (!caller) {
        const base = process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz";
        const resolution = [
          `AUTH_REQUIRED: Authentication required for tool '${toolName}'. A valid API key or authenticated session is required.`,
          "",
          "### How to Authenticate:",
          `1. Generate an API key at: ${base}/dashboard/keys`,
          "2. Configure your MCP client header: `Authorization: Bearer <your-api-key>`",
          `3. Or download a pre-configured MCP config at: ${base}/api/mcp/config?client=claude`,
          `4. For OAuth token issuance: use ${base}/api/oauth/token`,
          "",
          "### Available Public Discovery Tools (No Auth Required):",
          "- `list_skills`: Browse all 54 governed skills in the registry",
          "- `get_skill_routing`: Route a task or question to the best specialist skill",
          "- `get_skill_info`: View complete skill SDS specification, failure modes, and SHA-256 fingerprint",
          "- `skill_version_history`: View provenance and contribution audit ledger",
          "- `deployment_validate`: Validate deployment constitutions against DCS v1.1 gates",
          "- `system_health`: Gateway operational status and connection health",
        ].join("\n");

        return NextResponse.json(
          {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: resolution }],
              isError: true,
            },
          },
          { status: 401 },
        );
      }

      // ── skill_validate (AUTHENTICATED) ───────────────────────────────────────
      // F4-FIX: Validates both structural presence and content substance / placeholders.
      if (toolName === "skill_validate") {
        const validation = validateSdsArtifact(args.content);
        const text = JSON.stringify(
          {
            structuralVerdict: validation.structuralValid ? "PASS" : "FAIL",
            structuralScore: `${validation.present.length}/13`,
            qualityVerdict: validation.valid ? "PASS" : validation.structuralValid ? "NEEDS_REVISION" : "FAIL",
            qualityScore: `${validation.qualityScore}%`,
            substancePassed: validation.substancePassed,
            substanceIssues: validation.issues,
            results: SDS_COMPONENTS.map((component) => ({
              component,
              status: !validation.present.includes(component)
                ? "MISSING"
                : validation.issues.some((issue) => issue.includes(`Component '${component}'`))
                  ? "REJECTED"
                  : "PRESENT",
            })),
            nextStep: validation.valid
              ? "Run skill_contribute to submit this validated artifact for human review."
              : validation.issues.length > 0 && !validation.valid
                ? "Resolve all substance issues flagged above before submitting. This artifact will be rejected on contribution."
                : validation.structuralValid
                  ? "Resolve the substance and placeholder notices above before submitting."
                  : "Add all missing SDS components and validate again.",
          },
          null,
          2
        );
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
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

        const [record, artifact] = await Promise.all([
          prisma.skill.findFirst({
            where: {
              featureFlag: true,
              status: { not: "deprecated" },
              OR: [{ skillName }, { skillName: normalized }, { skillName: hyphenated }],
            },
          }),
          loadVerifiedSkillArtifact(skillName),
        ]);

        if (!artifact) {
          return toolError(id, "SKILL_NOT_FOUND", `Skill '${skillName}' not found in SkillOS Labs Inc registry.`, 404, requestId);
        }

        const registrySkill = artifact.skill;

        if (!record) {
          return toolError(id, "SKILL_POLICY_UNAVAILABLE", `Skill '${skillName}' has a registry artifact but no active entitlement metadata. No activation was performed.`, 503, requestId);
        }
        if (registrySkill.content.trim().length < 100) {
          return toolError(id, "SKILL_ARTIFACT_UNLOADABLE", `Skill '${skillName}' has no loadable registry artifact. No activation was performed.`, 503, requestId);
        }

        // Scope check: API keys with comma-separated skill-name allowlists are checked here.
        // OAuth JWT tokens carry IETF-style space-separated scopes ("mcp:read", "mcp:write",
        // "mcp:admin") — these must be treated as full access, not skill-name filters.
        // Session-authenticated callers always get scope: "full".
        const isOAuthScope = /^mcp:/.test(caller.scope) || caller.scope.split(" ").every((s) => s.startsWith("mcp:"));
        const allowedSkillNames = caller.scope === "full" || caller.scope === "read_only" || isOAuthScope
          ? null
          : caller.scope.split(",").map((scopeEntry) => scopeEntry.trim());
        if (allowedSkillNames && !allowedSkillNames.includes(record.skillName) && !allowedSkillNames.includes(skillName)) {
          return toolError(id, "FORBIDDEN", "This skill is outside the API key's permitted scope.", 403, requestId);
        }

        let entitlement;
        try {
          entitlement = await checkEntitlement({
            userId: caller.userId,
            plan: caller.plan,
            orgId: caller.orgId,
            role: caller.role,
            founderAccess: caller.role === "platform_owner",
            skillAccessLevel: record.accessLevel as SkillAccessLevel,
            skillName: record.skillName,
          });
        } catch (error) {
          console.error("[mcp] entitlement check failed", {
            requestId,
            errorType: error instanceof Error ? error.name : "unknown",
          });
          return toolError(id, "ENTITLEMENT_CHECK_FAILED", "Skill entitlement could not be verified. No activation was performed.", 503, requestId);
        }
        if (!entitlement.allowed) {
          return toolError(id, "FORBIDDEN", entitlement.reason === "plan_insufficient" ? "Your plan does not include this skill." : "Your activation quota has been reached.", 403, requestId);
        }

        // Return the exact immutable registry artifact. Database content is never
        // used here: it is mutable operational state, not published provenance.
        const artifactSha256 = artifact.sha256;
        const responseText = [
          `# SkillOS Labs Inc Skill Activated: ${registrySkill.displayName} (v${registrySkill.version})`,
          `- **Tier:** ${registrySkill.tier}`,
          `- **Domain:** ${registrySkill.domain}`,
          `- **Status:** ${registrySkill.status}`,
          `- **Access Level:** ${record.accessLevel}`,
          `- **Artifact SHA-256:** ${artifactSha256}`,
          "",
          "---",
          "",
          registrySkill.content,
        ].join("\n");

        recordUsage({
          userId: caller.userId,
          plan: caller.plan,
          orgId: caller.orgId,
          role: caller.role,
          skillAccessLevel: record.accessLevel as SkillAccessLevel,
          skillName: registrySkill.skillName,
        }).catch((error) => {
          // Usage telemetry must not turn a successful, authorized activation into
          // a generic server error. The artifact has already passed all gates.
          console.error("[mcp] activation telemetry failed", {
            requestId,
            errorType: error instanceof Error ? error.name : "unknown",
          });
        });

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: responseText }],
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
          "# Available SkillOS Labs Inc Tool Connectors",
          "> Note: This lists connector integrations available in the SkillOS Labs Inc catalog. To check which connectors have active credentials configured for your account, call `connector_status`.",
          "",
          ...(connectors.length === 0
            ? ["No connector records are currently configured in catalog."]
            : connectors.map((connector) => `- **${connector.name}** (\`${connector.slug}\`) — ${connector.category}; ${connector.authType}; Catalog status: available`)),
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
        const slug = typeof args.slug === "string" ? args.slug.trim() : "";
        if (!slug || !/^[a-z0-9_-]{2,64}$/.test(slug)) {
          return toolError(id, "INVALID_INPUT", "slug must be a connector identifier containing lowercase letters, numbers, hyphens, or underscores.", 400);
        }
        try {
          const { probeStoredConnector } = await import("@/lib/connector-probe");
          const probe = await probeStoredConnector({ userId: caller.userId, slug });
          if (!probe.ok) {
            const status = probe.code === "CONNECTOR_NOT_FOUND"
              ? "unknown_connector"
              : probe.code === "CREDENTIAL_NOT_FOUND"
                ? "not_connected"
                : "unhealthy";
            return NextResponse.json({
              jsonrpc: "2.0",
              id,
              result: {
                content: [{ type: "text", text: JSON.stringify({ status, code: probe.code, message: probe.message }, null, 2) }],
                isError: true,
              },
            });
          }
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  status: "healthy",
                  verificationLevel: probe.verificationLevel,
                  testedAt: probe.testedAt.toISOString(),
                  message: probe.message,
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          console.error("[mcp] connector probe failed", {
            requestId,
            errorType: error instanceof Error ? error.name : "unknown",
          });
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify({ status: "unhealthy", code: "CONNECTOR_TEST_FAILED", message: "The connector test could not be completed." }, null, 2) }],
              isError: true,
            },
          });
        }
      }

      if (toolName === "chain_skills") {
        const { handleChainSkills } = await import("@/lib/mcp-tools-fixed");
        return await handleChainSkills(args, caller, id, requestId);
      }

      // NOTE: create_workflow is handled earlier in the first auth path above (search "toolName === \"create_workflow\"").
      // No duplicate handler here — fall through to connector_status.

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
          select: { id: true, name: true, status: true, triggerType: true, requiresApproval: true, definition: true, updatedAt: true },
          orderBy: { updatedAt: "desc" },
          take: 25,
        });
        const text = workflows.length === 0
          ? "No workflows found."
          : ["# Workflows", "", ...workflows.map(
            (w) => {
              let gateState = "None";
              if (w.requiresApproval) {
                try {
                  const def = JSON.parse(w.definition) as { approvalGate?: { approved?: boolean; approvedAt?: string } };
                  gateState = def.approvalGate?.approved ? `Approved (${def.approvalGate.approvedAt})` : "Pending Approval";
                } catch {
                  gateState = "Pending Approval";
                }
              }
              return `- **${w.name}** (\`${w.id}\`) — Status: ${w.status} | Trigger: ${w.triggerType} | Gate: ${gateState} | Updated: ${new Date(w.updatedAt).toLocaleDateString()}`;
            }
          )].join("\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── workflow_trigger ─────────────────────────────────────────────────────
      if (toolName === "workflow_trigger") {
        const { isWorkflowExecutionEnabled } = await import("@/lib/workflow-execution");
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
        // Daily per-user run quota guard — enforced consistently across dashboard and MCP paths
        const { checkUserRunQuota } = await import("@/lib/workflow-executor");
        const runQuota = await checkUserRunQuota(caller.userId);
        if (!runQuota.allowed) {
          return toolError(id, "RUN_QUOTA_EXCEEDED", runQuota.reason ?? "Daily workflow run quota exceeded.", 429);
        }

        // Check if a prior approval stamp was recorded (via workflow_approve or /approve REST endpoint).
        let priorApprovalGranted = false;
        if (workflow.requiresApproval) {
          try {
            const def = JSON.parse(workflow.definition) as Record<string, unknown>;
            const gate = def.approvalGate as { approved?: boolean } | undefined;
            priorApprovalGranted = gate?.approved === true;
          } catch { /* treat as unapproved */ }
        }

        const runStatus = (!workflow.requiresApproval || priorApprovalGranted) ? "queued" : "awaiting_approval";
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
                  ? priorApprovalGranted
                    ? "Run queued — approval gate was pre-cleared via workflow_approve."
                    : "Run queued from the authenticated MCP caller."
                  : "Run requested from the authenticated MCP caller and awaits approval. Call workflow_approve first to clear the gate.",
              },
            },
          },
        });
        if (runStatus === "awaiting_approval") {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify({ runId: workflowRun.id, status: runStatus, nextStep: "Call workflow_approve with this workflow_id to clear the approval gate, then call workflow_trigger again." }, null, 2) }] },
          });
        }
        const dispatch = await dispatchWorkflowQueueEvent(workflowRun.id);
        if (dispatch.state !== "dispatched") {
          console.error("[mcp] workflow queue dispatch did not complete", {
            runId: workflowRun.id,
            state: dispatch.state,
            errorType: dispatch.errorType,
            runStatus: dispatch.state === "already_claimed" ? dispatch.runStatus : undefined,
          });
          const message = dispatch.state === "failed"
            ? "The execution queue rejected this run; the run was marked failed."
            : dispatch.state === "already_claimed"
              ? "Queue acknowledgement failed after a worker claimed this run. Check run status before retrying."
              : "Queue dispatch could not be confirmed. Check run status before retrying.";
          return toolError(id, "QUEUE_DISPATCH_FAILED", message, 503);
        }
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify({ runId: workflowRun.id, status: "queued" }, null, 2) }] },
        });
      }

      // ── marketplace_search ───────────────────────────────────────────────────
      if (toolName === "marketplace_search") {
        const query = args.query;
        if (!query) {
          return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "❌ Missing required parameter: 'query'" }], isError: true } });
        }
        const [skills, mcpListings] = await Promise.all([
          prisma.skill.findMany({
            where: {
              featureFlag: true,
              status: { not: "deprecated" },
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
          }),
          prisma.mcpServerListing.findMany({
            where: {
              status: "approved",
              scanResult: "pass",
              ...(typeof query === "string" && query.trim()
                ? {
                  OR: [
                    { name: { contains: String(query), mode: "insensitive" } },
                    { description: { contains: String(query), mode: "insensitive" } },
                    { toolList: { contains: String(query), mode: "insensitive" } },
                  ],
                }
                : {}),
            },
            orderBy: [{ trustScore: "desc" }, { installCount: "desc" }, { name: "asc" }],
            take: 15,
            select: { name: true, description: true, installCommand: true, toolList: true, trustScore: true, installCount: true },
          }),
        ]);
        const text = skills.length === 0 && mcpListings.length === 0
          ? `No marketplace skills matched: "${query}"`
          : [
            "# Marketplace Results",
            `Query: "${query}"`,
            "",
            ...skills.map((s: { skillName: string; displayName: string; version: string; tier: number; domain: string }) => `- **${s.displayName}** (\`${s.skillName}\` v${s.version}) — Tier ${s.tier} · ${s.domain}`),
            ...mcpListings.map((listing: { name: string; description: string; trustScore: number; installCount: number; installCommand: string }) => `- **${listing.name}** (MCP server) — ${listing.description} · Trust ${listing.trustScore} · Installs ${listing.installCount} · \`${listing.installCommand}\``),
          ].join("\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── user_context ─────────────────────────────────────────────────────────
      if (toolName === "user_context") {
        try {
          const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1_000);
          const [activeApiKeyCount, recentActivationCount, memberships] = await Promise.all([
            prisma.apiKey.count({ where: { userId: caller.userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } }),
            prisma.skillActivation.count({ where: { userId: caller.userId, createdAt: { gte: thirtyDaysAgo } } }),
            prisma.orgMembership.findMany({
              where: { userId: caller.userId },
              select: { role: true, org: { select: { id: true, slug: true, name: true, plan: true } } },
              orderBy: { invitedAt: "asc" },
              take: 25,
            }),
          ]);
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  userId: caller.userId,
                  role: caller.role,
                  plan: caller.plan,
                  apiKeyScope: caller.scope,
                  activeApiKeyCount,
                  skillActivationsLast30Days: recentActivationCount,
                  organisations: memberships.map((membership) => ({ ...membership.org, role: membership.role })),
                }, null, 2),
              }],
            },
          });
        } catch (error) {
          console.error("[mcp] user_context failed", error instanceof Error ? error.message : "unknown");
          return toolError(id, "USER_CONTEXT_UNAVAILABLE", "Caller context could not be loaded from storage.", 503);
        }
      }

      // ── knowledge_crawl ──────────────────────────────────────────────────────
      if (toolName === "knowledge_crawl") {
        return toolError(id, "KNOWLEDGE_SCOPE_UNAVAILABLE", "Knowledge crawling is disabled until document ownership is persisted end-to-end.", 503);
      }

      // ── research_share ───────────────────────────────────────────────────────
      if (toolName === "research_share") {
        const topic = typeof args.topic === "string" ? args.topic.trim() : "";
        const findings = typeof args.findings === "string" ? args.findings.trim() : "";
        if (topic.length < 3 || topic.length > 300 || findings.length < 3 || findings.length > 40_000) {
          return toolError(id, "INVALID_INPUT", "topic must be 3–300 characters and findings must be 3–40,000 characters.", 400);
        }
        const rawCitations: unknown[] = Array.isArray(args.citations) ? args.citations : [];
        const citations = rawCitations
          .filter((citation): citation is string => typeof citation === "string" && citation.length <= 2_000)
          .map((citation: string) => citation.trim())
          .filter(Boolean)
          .slice(0, 30);
        const citedUrls = citations.filter((citation: string) => {
          try {
            const url = new URL(citation);
            return url.protocol === "https:" || url.protocol === "http:";
          } catch {
            return false;
          }
        });
        const dossier = [
          `# Research Dossier: ${topic}`,
          "",
          "## Findings",
          findings,
          "",
          "## Evidence receipts",
          citedUrls.length ? citedUrls.map((citation: string, index: number) => `${index + 1}. ${citation}`).join("\n") : "No URL citations were supplied. Treat this dossier as uncited user-provided material.",
        ].join("\n");
        const founderKnowledge = await import("@/lib/founder-knowledge");
        try {
          const item = await founderKnowledge.createFounderKnowledgeItem({
            ownerId: caller.userId,
            sourceType: "text",
            rawContent: dossier,
            topics: ["research", topic],
            linkedSkills: [],
            visibility: "personal",
          });
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({ id: item.id, status: "queued", visibility: "personal", citationCount: citedUrls.length }, null, 2),
              }],
            },
          });
        } catch (error) {
          if (error instanceof founderKnowledge.FounderKnowledgeConfigurationError) return toolError(id, "RESEARCH_SHARE_UNAVAILABLE", error.message, 503);
          console.error("[mcp] research_share failed", error instanceof Error ? error.message : "unknown");
          return toolError(id, "RESEARCH_SHARE_FAILED", "The dossier could not be saved. No knowledge item was created.", 503);
        }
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
          `✅ Published to the SkillOS Labs Inc database registry and browse surface (/skills/${skill.skillName}).`,
        ].join("\n");
        return NextResponse.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      }

      // ── skill_evaluate ───────────────────────────────────────────────────────
      if (toolName === "skill_evaluate") {
        const { handleSkillEvaluate } = await import("@/lib/mcp-tools-fixed");
        return await handleSkillEvaluate(args, caller, id, requestId);
      }



      // ── workflow_pause ───────────────────────────────────────────────────────
      if (toolName === "workflow_pause") {
        if (!caller) return toolError(id, "UNAUTHORIZED", "Authentication required to pause workflows.");
        const workflowId = args.workflow_id || args.workflowId;
        if (!workflowId) return toolError(id, "INVALID_PARAMS", "workflow_id is required.");
        const reason = args.reason || "Paused via MCP tool call";

        const workflow = await prisma.workflow.findFirst({
          where: {
            id: workflowId,
            ...(caller.role === "platform_owner" ? {} : { userId: caller.userId }),
          },
        });

        if (!workflow) {
          return toolError(id, "NOT_FOUND", `Workflow '${workflowId}' not found or access denied.`);
        }

        const updated = await prisma.workflow.update({
          where: { id: workflowId },
          data: { status: "paused" },
        });

        const pausedRuns = await prisma.workflowRun.updateMany({
          where: {
            workflowId,
            status: { in: ["queued", "running", "awaiting_approval"] },
          },
          data: { status: "cancelled", error: `Execution held: ${reason}` },
        });

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: [
                  `⏸️ **Workflow Paused**: '${updated.name}' (ID: \`${updated.id}\`)`,
                  `- **New Status:** \`paused\``,
                  `- **Reason:** ${reason}`,
                  `- **Active Runs Held:** ${pausedRuns.count}`,
                  `- **Paused At:** ${new Date().toISOString()}`,
                ].join("\n"),
              },
            ],
          },
        });
      }

      // ── workflow_approve ─────────────────────────────────────────────────────
      if (toolName === "workflow_approve") {
        if (!caller) return toolError(id, "UNAUTHORIZED", "Authentication required to approve workflows.");

        const workflowId = typeof args.workflow_id === "string" ? args.workflow_id.trim() : "";
        if (!workflowId) return toolError(id, "INVALID_PARAMS", "workflow_id is required.", 400);

        const approved = args.approved !== false; // default true
        const reason = typeof args.reason === "string" ? args.reason.trim() : undefined;
        if (reason !== undefined && (reason.length < 10 || reason.length > 500)) {
          return toolError(id, "INVALID_PARAMS", "reason must be between 10 and 500 characters.", 400);
        }

        const workflow = await prisma.workflow.findFirst({
          where: {
            id: workflowId,
            ...(caller.role === "platform_owner" ? {} : { userId: caller.userId }),
          },
        });

        if (!workflow) {
          return toolError(id, "NOT_FOUND", `Workflow '${workflowId}' not found or access denied.`);
        }

        if (!workflow.requiresApproval) {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{
                type: "text",
                text: JSON.stringify({
                  status: "no_gate",
                  message: "This workflow does not have an approval gate — workflow_trigger can run it directly.",
                  workflowId,
                }),
              }],
            },
          });
        }

        // Stamp approval record into the definition JSON
        let definition: Record<string, unknown> = {};
        try { definition = JSON.parse(workflow.definition) as Record<string, unknown>; } catch { definition = {}; }

        const now = new Date().toISOString();
        if (approved) {
          definition.approvalGate = {
            approved: true,
            approvedAt: now,
            approvedBy: `api-key:${caller.userId}`,
            reason: reason ?? null,
          };
        } else {
          delete definition.approvalGate;
        }

        await prisma.workflow.updateMany({
          where: { id: workflowId, ...(caller.role === "platform_owner" ? {} : { userId: caller.userId }) },
          data: {
            definition: JSON.stringify(definition),
            status: approved ? "ready" : "draft",
          },
        });

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{
              type: "text",
              text: JSON.stringify({
                status: approved ? "approved" : "revoked",
                workflowId,
                approved,
                approvedAt: approved ? now : null,
                approvedBy: approved ? `api-key:${caller.userId}` : null,
                reason: approved ? (reason ?? null) : null,
                message: approved
                  ? "Approval recorded. You may now call workflow_trigger to run this workflow."
                  : "Approval revoked. The workflow requires re-approval before it can run.",
              }, null, 2),
            }],
          },
        });
      }

      // ── workflow_run_status ──────────────────────────────────────────────────
      if (toolName === "workflow_run_status") {
        if (!caller) return toolError(id, "UNAUTHORIZED", "Authentication required to inspect workflow runs.");

        const runId = typeof args.run_id === "string" ? args.run_id.trim() : "";
        if (!runId) return toolError(id, "INVALID_PARAMS", "run_id is required.", 400);

        const workflowId = typeof args.workflow_id === "string" ? args.workflow_id.trim() : undefined;

        const run = await prisma.workflowRun.findFirst({
          where: {
            id: runId,
            ...(workflowId ? { workflowId } : {}),
            ...(caller.role === "platform_owner" ? {} : { workflow: { userId: caller.userId } }),
          },
          include: {
            events: { orderBy: { createdAt: "asc" } },
            workflow: {
              select: {
                id: true,
                name: true,
                status: true,
                requiresApproval: true,
              },
            },
          },
        });

        if (!run) {
          return toolError(id, "NOT_FOUND", `Workflow run '${runId}' not found or access denied.`);
        }

        let parsedInput: Record<string, unknown> = {};
        let parsedOutput: Record<string, unknown> | null = null;
        try { parsedInput = run.input ? JSON.parse(run.input) : {}; } catch { parsedInput = {}; }
        try { parsedOutput = run.output ? JSON.parse(run.output) : null; } catch { parsedOutput = null; }

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{
              type: "text",
              text: JSON.stringify({
                runId: run.id,
                workflowId: run.workflowId,
                workflowName: run.workflow.name,
                status: run.status,
                startedAt: run.startedAt,
                finishedAt: run.finishedAt,
                error: run.error,
                input: parsedInput,
                output: parsedOutput,
                eventCount: run.events.length,
                events: run.events.map((e) => ({
                  type: e.type,
                  message: e.message,
                  metadata: e.metadata ? JSON.parse(e.metadata) : null,
                  timestamp: e.createdAt,
                })),
              }, null, 2),
            }],
          },
        });
      }

      // ── knowledge_search ─────────────────────────────────────────────────────
      if (toolName === "knowledge_search") {
        const query = typeof args.query === "string" ? args.query.trim() : "";
        if (!query) return toolError(id, "INVALID_PARAMS", "query is required.");
        const sourceType = typeof args.source_type === "string" ? args.source_type : undefined;
        const limit = Math.min(25, Math.max(1, Number(args.limit) || 5));

        const docs = await prisma.knowledgeDocument.findMany({
          where: {
            AND: [
              {
                OR: [
                  { expiresAt: null },
                  { expiresAt: { gt: new Date() } },
                ],
              },
              ...(sourceType ? [{ sourceType }] : []),
              {
                OR: [
                  { title: { contains: query, mode: "insensitive" } },
                  { content: { contains: query, mode: "insensitive" } },
                ],
              },
            ],
          },
          orderBy: [{ authorityScore: "desc" }, { retrievedAt: "desc" }],
          take: limit,
        });

        const output = [
          `# Knowledge Documents matching "${query}" (${docs.length} found)`,
          ...docs.map((d, i) =>
            `### ${i + 1}. ${d.title}\n` +
            `- **Source Type:** \`${d.sourceType}\` (ID: ${d.sourceId})\n` +
            `- **Authority Score:** ${d.authorityScore}/100\n` +
            `- **URL:** ${d.url || "N/A"}\n` +
            `- **Retrieved:** ${d.retrievedAt.toISOString()}\n\n` +
            `${d.content.slice(0, 350)}${d.content.length > 350 ? "…" : ""}`
          ),
        ].join("\n\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: output }],
          },
        });
      }

      // ── decision_history ─────────────────────────────────────────────────────
      if (toolName === "decision_history") {
        const limit = Math.min(50, Math.max(1, Number(args.limit) || 10));
        const type = typeof args.type === "string" ? args.type : undefined;
        const aligned = typeof args.aligned === "boolean" ? args.aligned : undefined;

        const records = await prisma.decisionRecord.findMany({
          where: {
            idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } },
            ...(caller && caller.role !== "admin" ? { humanDecidedById: caller.userId } : {}),
            ...(type ? { type } : {}),
            ...(aligned !== undefined ? { alignedWithAi: aligned } : {}),
          },
          orderBy: { createdAt: "desc" },
          take: limit,
          select: {
            id: true,
            type: true,
            context: true,
            aiModel: true,
            aiRecommendation: true,
            aiConfidence: true,
            humanDecision: true,
            alignedWithAi: true,
            humanStatedReason: true,
            outcomeDescription: true,
            humanDecidedAt: true,
          },
        });

        const output = [
          `# Decision Audit Ledger (${records.length} records)`,
          ...records.map((d, i) =>
            `### ${i + 1}. [${d.type}] ${d.humanDecidedAt.toISOString().split("T")[0]}\n` +
            `- **AI Model:** ${d.aiModel} (${d.aiConfidence} confidence)\n` +
            `- **AI Recommendation:** \`${d.aiRecommendation}\`\n` +
            `- **Human Decision:** \`${d.humanDecision}\` (Aligned: ${d.alignedWithAi ? "Yes" : "No"})\n` +
            (d.humanStatedReason ? `- **Override/Stated Reason:** "${d.humanStatedReason}"\n` : "") +
            (d.outcomeDescription ? `- **Recorded Outcome:** ${d.outcomeDescription}\n` : "") +
            `- **Context:** ${d.context.slice(0, 150)}...`
          ),
        ].join("\n\n");

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: output }],
          },
        });
      }

      // ── policy_authorize ─────────────────────────────────────────────────────
      if (toolName === "policy_authorize") {
        const { passport, capability, resource, intent } = args as {
          passport: string;
          capability: string;
          resource: string;
          intent: string;
        };

        if (!passport || !capability || !resource || !intent) {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: "passport, capability, resource, and intent are all required" },
          });
        }

        const { authorize } = await import("@/lib/agent-passport/policy");
        const decision = await authorize(
          { passport, capability, resource, intent },
          { requestIp: req.headers.get("x-forwarded-for") ?? undefined }
        );

        const lines: string[] = [
          `## Authorization Decision: ${decision.decision}`,
          "",
          `**Decision ID:** ${decision.decisionId}`,
          `**Reason:** ${decision.reason}`,
          `**Capability:** ${capability}`,
          `**Resource:** ${resource}`,
          `**Policy:** ${decision.policyReference.name} (v${decision.policyReference.version})`,
          `**Timestamp:** ${decision.timestamp}`,
        ];

        if (decision.decision === "ALLOW" && decision.grant) {
          lines.push("", `**Execution Grant:** ${decision.grant.id}`);
          lines.push(`**Grant Type:** ${decision.grant.type}`);
          lines.push(`**Grant Expires:** ${decision.grant.expiresAt}`);
        }

        if (decision.decision === "REQUIRE_APPROVAL" && decision.approvalRequestId) {
          lines.push("", `**Approval Request ID:** ${decision.approvalRequestId}`);
          lines.push("Human approval must be obtained before execution can proceed.");
        }

        if (decision.decision === "INCONCLUSIVE") {
          lines.push("", "⚠️ Authorization system returned INCONCLUSIVE. Execution is blocked by default.");
        }

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: lines.join("\n") }],
          },
        });
      }

      // ── conformance_status ───────────────────────────────────────────────────
      if (toolName === "conformance_status") {
        const { tool_name } = args as { tool_name?: string };

        // Fetch conformance matrix from our own endpoint (same process, no network hop needed)
        const CONFORMANCE_STATUSES: Record<string, { status: string; sideEffectClass: string; authRequirement: string; evidenceCaptured: boolean; notes?: string }> = {
          list_skills:         { status: "VERIFIED",     sideEffectClass: "read",     authRequirement: "api_key",  evidenceCaptured: false },
          activate_skill:      { status: "VERIFIED",     sideEffectClass: "read",     authRequirement: "api_key",  evidenceCaptured: false },
          get_skill_info:      { status: "VERIFIED",     sideEffectClass: "read",     authRequirement: "api_key",  evidenceCaptured: false },
          workflow_list:       { status: "VERIFIED",     sideEffectClass: "read",     authRequirement: "api_key",  evidenceCaptured: false },
          workflow_trigger:    { status: "PARTIAL",      sideEffectClass: "execute",  authRequirement: "api_key",  evidenceCaptured: false, notes: "Evidence emission pending passport integration" },
          workflow_run_status: { status: "VERIFIED",     sideEffectClass: "read",     authRequirement: "api_key",  evidenceCaptured: false },
          knowledge_query:     { status: "PARTIAL",      sideEffectClass: "read",     authRequirement: "api_key",  evidenceCaptured: true,  notes: "Model provider unavailability returns INCONCLUSIVE correctly" },
          decision_log:        { status: "VERIFIED",     sideEffectClass: "write",    authRequirement: "api_key",  evidenceCaptured: true  },
          audit_log:           { status: "VERIFIED",     sideEffectClass: "read",     authRequirement: "session",  evidenceCaptured: false },
          system_health:       { status: "VERIFIED",     sideEffectClass: "read",     authRequirement: "none",     evidenceCaptured: false },
          policy_authorize:    { status: "PARTIAL",      sideEffectClass: "write",    authRequirement: "passport", evidenceCaptured: true,  notes: "Full EdDSA signing pending key rotation hook" },
          conformance_status:  { status: "VERIFIED",     sideEffectClass: "read",     authRequirement: "api_key",  evidenceCaptured: false },
          github:              { status: "PARTIAL",      sideEffectClass: "write",    authRequirement: "passport", evidenceCaptured: true,  notes: "Read path verified; write requires REQUIRE_APPROVAL" },
          "oauth-oidc-bridge": { status: "PARTIAL",      sideEffectClass: "read",     authRequirement: "passport", evidenceCaptured: true,  notes: "Phase D: OIDC delegation live; cross-tenant isolation under review" },
        };

        if (tool_name) {
          const entry = CONFORMANCE_STATUSES[tool_name];
          if (!entry) {
            return NextResponse.json({
              jsonrpc: "2.0",
              id,
              result: {
                content: [{ type: "text", text: `Unknown tool: '${tool_name}'. Check /api/conformance/matrix for the full list.` }],
              },
            });
          }
          const lines = [
            `## Conformance: ${tool_name}`,
            "",
            `**Status:** ${entry.status}`,
            `**Side-Effect Class:** ${entry.sideEffectClass}`,
            `**Auth Requirement:** ${entry.authRequirement}`,
            `**Evidence Captured:** ${entry.evidenceCaptured ? "Yes" : "No"}`,
            ...(entry.notes ? [`**Notes:** ${entry.notes}`] : []),
            "",
            `Full matrix: GET /api/conformance/matrix`,
            `Badge embed: GET /api/conformance/badge/${tool_name}`,
          ];
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: lines.join("\n") }] },
          });
        }

        // Full summary
        const entries = Object.entries(CONFORMANCE_STATUSES);
        const verified = entries.filter(([, v]) => v.status === "VERIFIED").length;
        const partial = entries.filter(([, v]) => v.status === "PARTIAL").length;
        const unavailable = entries.filter(([, v]) => v.status === "UNAVAILABLE").length;
        const lines = [
          "## SkillOS Conformance Matrix Summary",
          "",
          `**Total Tools/Adapters:** ${entries.length}`,
          `**VERIFIED:** ${verified}`,
          `**PARTIAL:** ${partial}`,
          `**UNAVAILABLE:** ${unavailable}`,
          "",
          "| Tool | Status | Side-Effects | Auth |",
          "|------|--------|--------------|------|",
          ...entries.map(([name, v]) => `| ${name} | ${v.status} | ${v.sideEffectClass} | ${v.authRequirement} |`),
          "",
          "Full machine-readable matrix: GET /api/conformance/matrix",
        ];
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: lines.join("\n") }] },
        });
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
