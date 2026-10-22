/**
 * SkillOS Labs Inc Full Body Scan — 7-Layer Platform Health Diagnostic
 *
 * GET /api/admin/health-scan
 *
 * Admin-only endpoint that runs a comprehensive, real-time diagnostic across
 * seven platform layers in parallel and returns a structured health report.
 *
 * Layers:
 *   L1 — Database connectivity & schema integrity
 *   L2 — Registry consistency (skill count, SDS compliance, tier distribution)
 *   L3 — Auth & security surface (env vars, admin config, rate-limit store)
 *   L4 — External integrations (OpenAI, Anthropic, Resend, Paystack)
 *   L5 — MCP runtime (tool count, endpoint reachability)
 *   L6 — Ingestion pipeline (Inngest, knowledge document health)
 *   L7 — Edge runtime compatibility (no process.stderr, env var coverage)
 *
 * Each layer returns: { status: "ok" | "warn" | "error", checks: Check[], ms: number }
 * Overall: { status: "healthy" | "degraded" | "critical", layers: Layer[], ts: string }
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWorkflowMcpSigningKeyConfigured } from "@/lib/workflow-mcp-auth";
import { getAllSkills } from "@/lib/skill-reader";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// ─── Types ───────────────────────────────────────────────────────────────────

type CheckStatus = "ok" | "warn" | "error";

interface Check {
  name: string;
  status: CheckStatus;
  detail: string;
  ms?: number;
}

interface LayerResult {
  id: string;
  name: string;
  status: CheckStatus;
  checks: Check[];
  ms: number;
  error?: string;
}

interface ScanReport {
  status: "healthy" | "degraded" | "critical";
  score: number; // 0–100
  layers: LayerResult[];
  ts: string;
  durationMs: number;
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function layerStatus(checks: Check[]): CheckStatus {
  if (checks.some((c) => c.status === "error")) return "error";
  if (checks.some((c) => c.status === "warn")) return "warn";
  return "ok";
}

async function timed<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const start = Date.now();
  const result = await fn();
  return { result, ms: Date.now() - start };
}

async function probeUrl(url: string, options?: RequestInit): Promise<{ ok: boolean; status: number; ms: number }> {
  const start = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), ...options });
    return { ok: res.ok, status: res.status, ms: Date.now() - start };
  } catch {
    return { ok: false, status: 0, ms: Date.now() - start };
  }
}

// ─── Layer 1: Database ────────────────────────────────────────────────────────

async function checkDatabase(): Promise<LayerResult> {
  const start = Date.now();
  const checks: Check[] = [];

  try {
    // Basic connectivity
    const connStart = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    checks.push({ name: "Connectivity", status: "ok", detail: "SELECT 1 succeeded", ms: Date.now() - connStart });

    // Table counts — sanity check schema is migrated
    const tableStart = Date.now();
    const [userCount, subCount, skillCount, connectorCount] = await Promise.all([
      prisma.user.count().catch(() => null),
      prisma.subscription.count().catch(() => null),
      prisma.skill.count().catch(() => null),
      prisma.connector.count().catch(() => null),
    ]);
    const tableMs = Date.now() - tableStart;

    if (userCount === null) {
      checks.push({ name: "Schema: users", status: "error", detail: "users table unreachable", ms: tableMs });
    } else {
      checks.push({ name: "Schema: users", status: "ok", detail: `${userCount} rows`, ms: tableMs });
    }

    if (skillCount === null) {
      checks.push({ name: "Schema: skills", status: "warn", detail: "skills table unreachable (may not be migrated)", ms: tableMs });
    } else {
      checks.push({ name: "Schema: skills", status: "ok", detail: `${skillCount} rows`, ms: tableMs });
    }

    checks.push({
      name: "Schema: subscriptions",
      status: subCount !== null ? "ok" : "warn",
      detail: subCount !== null ? `${subCount} rows` : "table unreachable",
      ms: tableMs,
    });

    checks.push({
      name: "Schema: connectors",
      status: connectorCount !== null ? "ok" : "warn",
      detail: connectorCount !== null ? `${connectorCount} rows` : "table unreachable",
      ms: tableMs,
    });

    // Pool latency check
    const latencyStart = Date.now();
    await prisma.$queryRaw`SELECT NOW()`;
    const latencyMs = Date.now() - latencyStart;
    checks.push({
      name: "Pool latency",
      status: latencyMs < 200 ? "ok" : latencyMs < 500 ? "warn" : "error",
      detail: `${latencyMs}ms round-trip`,
      ms: latencyMs,
    });
  } catch (err) {
    checks.push({ name: "Connectivity", status: "error", detail: `DB unreachable: ${err instanceof Error ? err.message : "unknown"}` });
  }

  return {
    id: "L1",
    name: "Database",
    status: layerStatus(checks),
    checks,
    ms: Date.now() - start,
  };
}

// ─── Layer 2: Registry ────────────────────────────────────────────────────────

async function checkRegistry(): Promise<LayerResult> {
  const start = Date.now();
  const checks: Check[] = [];

  try {
    const skills = await getAllSkills();
    const total = skills.length;

    // Canonical count
    checks.push({
      name: "Skill count",
      status: total >= 54 ? "ok" : total >= 50 ? "warn" : "error",
      detail: `${total} skills loaded (canonical: 54)`,
    });

    // Tier distribution
    const tierDist: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const s of skills) {
      if (s.tier in tierDist) tierDist[s.tier]++;
    }
    const missingTiers = Object.entries(tierDist).filter(([, count]) => count === 0).map(([tier]) => `tier-${tier}`);
    checks.push({
      name: "Tier coverage",
      status: missingTiers.length === 0 ? "ok" : "warn",
      detail: missingTiers.length === 0
        ? `T0:${tierDist[0]} T1:${tierDist[1]} T2:${tierDist[2]} T3:${tierDist[3]} T4:${tierDist[4]}`
        : `Missing: ${missingTiers.join(", ")}`,
    });

    // SDS compliance: check for required fields on each skill
    const malformed = skills.filter(
      (s) => !s.skillName || s.tier === undefined || !s.domain
    );
    checks.push({
      name: "SDS field completeness",
      status: malformed.length === 0 ? "ok" : malformed.length <= 3 ? "warn" : "error",
      detail: malformed.length === 0
        ? "All skills have required fields"
        : `${malformed.length} skills missing skillName/tier/domain`,
    });

    // Domain coverage
    const domains = new Set(skills.map((s) => s.domain).filter(Boolean));
    checks.push({
      name: "Domain diversity",
      status: domains.size >= 10 ? "ok" : "warn",
      detail: `${domains.size} unique domains`,
    });
  } catch (err) {
    checks.push({ name: "Registry load", status: "error", detail: `getAllSkills() failed: ${err instanceof Error ? err.message : "unknown"}` });
  }

  return {
    id: "L2",
    name: "Registry",
    status: layerStatus(checks),
    checks,
    ms: Date.now() - start,
  };
}

// ─── Layer 3: Auth & Security ─────────────────────────────────────────────────

async function checkAuthSecurity(): Promise<LayerResult> {
  const start = Date.now();
  const checks: Check[] = [];

  // Required auth env vars
  const authVars = ["AUTH_SECRET", "GITHUB_ID", "GITHUB_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];
  const missingAuth = authVars.filter((v) => !process.env[v]);
  checks.push({
    name: "Auth env vars",
    status: missingAuth.length === 0 ? "ok" : "error",
    detail: missingAuth.length === 0 ? "All required auth vars present" : `Missing: ${missingAuth.join(", ")}`,
  });

  // Admin handle config
  const handles = process.env.ADMIN_GITHUB_HANDLES;
  const isHandleConfigured = handles && handles.trim().length > 0 && handles.trim() !== "your-github-handle";
  checks.push({
    name: "Admin handle config",
    status: isHandleConfigured ? "ok" : "error",
    detail: isHandleConfigured
      ? `${handles!.split(",").length} handle(s) configured`
      : "ADMIN_GITHUB_HANDLES is missing or still set to placeholder",
  });

  // Connector encryption key
  const connKey = process.env.CONNECTOR_ENCRYPTION_KEY;
  checks.push({
    name: "Connector encryption key",
    status: connKey && connKey.length >= 64 ? "ok" : "warn",
    detail: connKey ? `${connKey.length}-char hex key present` : "CONNECTOR_ENCRYPTION_KEY not set",
  });

  // AUTH_URL / NEXT_PUBLIC_URL
  const authUrl = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
  const publicUrl = process.env.NEXT_PUBLIC_URL;
  checks.push({
    name: "URL configuration",
    status: publicUrl ? "ok" : "warn",
    detail: `NEXT_PUBLIC_URL: ${publicUrl ?? "not set"} | AUTH_URL: ${authUrl ?? "not set"}`,
  });

  // Trust host (required for Vercel deployments)
  const trustHost = process.env.AUTH_TRUST_HOST;
  checks.push({
    name: "AUTH_TRUST_HOST",
    status: trustHost === "true" ? "ok" : "warn",
    detail: trustHost === "true" ? "Enabled (required for Vercel)" : "Not set — may cause auth failures on Vercel",
  });

  return {
    id: "L3",
    name: "Auth & Security",
    status: layerStatus(checks),
    checks,
    ms: Date.now() - start,
  };
}

// ─── Layer 4: External Integrations ──────────────────────────────────────────

async function checkIntegrations(): Promise<LayerResult> {
  const start = Date.now();
  const checks: Check[] = [];

  // OpenAI
  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    const { ok, status, ms } = await probeUrl("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${openaiKey}` },
    });
    checks.push({
      name: "OpenAI API",
      status: ok ? "ok" : status === 401 ? "error" : "warn",
      detail: ok ? `Reachable (${ms}ms)` : `HTTP ${status} (${ms}ms)`,
      ms,
    });
  } else {
    checks.push({ name: "OpenAI API", status: "error", detail: "OPENAI_API_KEY not set" });
  }

  // Anthropic
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  checks.push({
    name: "Anthropic API",
    status: anthropicKey ? "ok" : "warn",
    detail: anthropicKey ? "Key configured" : "ANTHROPIC_API_KEY not set",
  });

  // Gemini
  const geminiKey = process.env.GEMINI_API_KEY;
  checks.push({
    name: "Gemini API",
    status: geminiKey ? "ok" : "warn",
    detail: geminiKey ? "Key configured" : "GEMINI_API_KEY not set",
  });

  // Resend (email)
  const resendKey = process.env.RESEND_API_KEY;
  checks.push({
    name: "Resend (email)",
    status: resendKey ? "ok" : "warn",
    detail: resendKey ? "Key configured" : "RESEND_API_KEY not set — transactional email disabled",
  });

  // Paystack
  const paystackKey = process.env.PAYSTACK_SECRET_KEY ?? process.env.PAYSTACK_API_KEY;
  const paystackEnabled = process.env.PAYSTACK_BILLING_ENABLED === "true";
  checks.push({
    name: "Paystack (billing)",
    status: paystackKey ? "ok" : paystackEnabled ? "error" : "warn",
    detail: paystackKey
      ? `Key configured (billing ${paystackEnabled ? "enabled" : "disabled"})`
      : "PAYSTACK_SECRET_KEY not set",
  });

  // Tavily (search)
  const tavilyKey = process.env.TAVILY_API_KEY;
  checks.push({
    name: "Tavily (search)",
    status: tavilyKey ? "ok" : "warn",
    detail: tavilyKey ? "Key configured" : "TAVILY_API_KEY not set — web search disabled",
  });

  return {
    id: "L4",
    name: "Integrations",
    status: layerStatus(checks),
    checks,
    ms: Date.now() - start,
  };
}

// ─── Layer 5: MCP Runtime ─────────────────────────────────────────────────────

async function checkMcpRuntime(): Promise<LayerResult> {
  const start = Date.now();
  const checks: Check[] = [];

  const baseUrl = process.env.NEXT_PUBLIC_URL ?? process.env.PLATFORM_API_URL ?? "http://localhost:3000";
  const mcpUrl = `${baseUrl}/api/mcp`;

  // Probe the MCP endpoint with a list_tools call
  const { ok, status, ms } = await probeUrl(mcpUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "health-scan", method: "tools/list", params: {} }),
  });

  checks.push({
    name: "MCP endpoint reachable",
    status: ok ? "ok" : status === 401 ? "warn" : "error",
    detail: ok ? `tools/list responded (${ms}ms)` : `HTTP ${status} (${ms}ms)`,
    ms,
  });

  if (ok) {
    try {
      const mcpRes = await fetch(mcpUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: "health-scan-tools", method: "tools/list", params: {} }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await mcpRes.json() as { result?: { tools?: unknown[] }; error?: unknown };
      const toolCount = data?.result?.tools?.length ?? 0;
      checks.push({
        name: "MCP tool surface",
        status: toolCount >= 20 ? "ok" : toolCount >= 10 ? "warn" : "error",
        detail: `${toolCount} tools registered`,
      });
    } catch {
      checks.push({ name: "MCP tool surface", status: "warn", detail: "Could not parse tool list response" });
    }
  }

  // Workflow MCP requests use short-lived, owner-scoped tokens signed by Auth.js.
  const workflowMcpSigningReady = isWorkflowMcpSigningKeyConfigured();
  checks.push({
    name: "Workflow-scoped MCP authorization",
    status: workflowMcpSigningReady ? "ok" : process.env.WORKFLOW_EXECUTION_ENABLED === "true" ? "error" : "warn",
    detail: workflowMcpSigningReady ? "Auth.js signing secret is configured" : "AUTH_SECRET or NEXTAUTH_SECRET must contain at least 32 bytes",
  });

  return {
    id: "L5",
    name: "MCP Runtime",
    status: layerStatus(checks),
    checks,
    ms: Date.now() - start,
  };
}

// ─── Layer 6: Ingestion Pipeline ──────────────────────────────────────────────

async function checkIngestionPipeline(): Promise<LayerResult> {
  const start = Date.now();
  const checks: Check[] = [];

  try {
    // Knowledge document health
    const [docCount, failedDocs, avgScore] = await Promise.all([
      prisma.knowledgeDocument.count().catch(() => null),
      prisma.founderKnowledgeItem.count({ where: { ingestionStatus: "failed" } }).catch(() => null),
      prisma.knowledgeDocument.aggregate({ _avg: { authorityScore: true } }).catch(() => null),
    ]);

    if (docCount === null) {
      checks.push({ name: "Knowledge documents", status: "warn", detail: "Table unreachable" });
    } else {
      checks.push({
        name: "Knowledge documents",
        status: "ok",
        detail: `${docCount} total documents`,
      });
    }

    if (failedDocs !== null) {
      const failRate = docCount && docCount > 0 ? (failedDocs / docCount) * 100 : 0;
      checks.push({
        name: "Ingestion failure rate",
        status: failedDocs === 0 ? "ok" : failRate < 10 ? "warn" : "error",
        detail: `${failedDocs} failed items / ${docCount ?? "?"} total documents`,
      });
    }

    if (avgScore?._avg?.authorityScore !== null && avgScore?._avg?.authorityScore !== undefined) {
      const score = Math.round(avgScore._avg.authorityScore);
      checks.push({
        name: "Avg authority score",
        status: score >= 70 ? "ok" : score >= 50 ? "warn" : "error",
        detail: `${score}/100`,
      });
    }

    // Embedding model config
    const openaiKey = process.env.OPENAI_API_KEY;
    checks.push({
      name: "Embedding model",
      status: openaiKey ? "ok" : "error",
      detail: openaiKey ? "text-embedding-3-small via OpenAI" : "OPENAI_API_KEY missing — embeddings disabled",
    });

    // Inngest env
    const inngestKey = process.env.INNGEST_EVENT_KEY;
    const inngestSignKey = process.env.INNGEST_SIGNING_KEY;
    checks.push({
      name: "Inngest config",
      status: inngestKey && inngestSignKey ? "ok" : "warn",
      detail: inngestKey && inngestSignKey
        ? "Event key and signing key configured"
        : `Missing: ${[!inngestKey && "INNGEST_EVENT_KEY", !inngestSignKey && "INNGEST_SIGNING_KEY"].filter(Boolean).join(", ")}`,
    });
  } catch (err) {
    checks.push({ name: "Ingestion pipeline", status: "error", detail: `Check failed: ${err instanceof Error ? err.message : "unknown"}` });
  }

  return {
    id: "L6",
    name: "Ingestion Pipeline",
    status: layerStatus(checks),
    checks,
    ms: Date.now() - start,
  };
}

// ─── Layer 7: Edge Runtime Compatibility ─────────────────────────────────────

async function checkEdgeRuntime(): Promise<LayerResult> {
  const start = Date.now();
  const checks: Check[] = [];

  // Node.js version
  const nodeVersion = process.version;
  const [major] = nodeVersion.replace("v", "").split(".").map(Number);
  checks.push({
    name: "Node.js version",
    status: major >= 20 ? "ok" : major >= 18 ? "warn" : "error",
    detail: `${nodeVersion} (required: >=20)`,
  });

  // Critical env var coverage
  const criticalVars = [
    "DATABASE_URL",
    "DIRECT_URL",
    "AUTH_SECRET",
    "NEXT_PUBLIC_URL",
    "ADMIN_GITHUB_HANDLES",
    "CONNECTOR_ENCRYPTION_KEY",
  ];
  const missingCritical = criticalVars.filter((v) => !process.env[v]);
  checks.push({
    name: "Critical env coverage",
    status: missingCritical.length === 0 ? "ok" : missingCritical.length <= 2 ? "warn" : "error",
    detail: missingCritical.length === 0
      ? `All ${criticalVars.length} critical vars present`
      : `Missing (${missingCritical.length}): ${missingCritical.join(", ")}`,
  });

  // Optional but recommended vars
  const optionalVars = ["RESEND_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "INNGEST_EVENT_KEY"];
  const missingOptional = optionalVars.filter((v) => !process.env[v]);
  if (!process.env.PAYSTACK_SECRET_KEY && !process.env.PAYSTACK_API_KEY) {
    missingOptional.push("PAYSTACK_SECRET_KEY");
  }
  checks.push({
    name: "Optional env coverage",
    status: missingOptional.length === 0 ? "ok" : missingOptional.length <= 2 ? "warn" : "error",
    detail: missingOptional.length === 0
      ? "All optional integration keys set"
      : `Missing (${missingOptional.length}): ${missingOptional.join(", ")}`,
  });

  // Memory baseline
  if (typeof process !== "undefined" && process.memoryUsage) {
    const mem = process.memoryUsage();
    const heapMb = Math.round(mem.heapUsed / 1024 / 1024);
    checks.push({
      name: "Heap usage",
      status: heapMb < 256 ? "ok" : heapMb < 512 ? "warn" : "error",
      detail: `${heapMb}MB heap used`,
    });
  }

  return {
    id: "L7",
    name: "Edge Compatibility",
    status: layerStatus(checks),
    checks,
    ms: Date.now() - start,
  };
}

// ─── Score Calculator ─────────────────────────────────────────────────────────

function computeScore(layers: LayerResult[]): number {
  const weights: Record<string, number> = {
    L1: 25, // DB most critical
    L2: 15,
    L3: 20, // Auth & security
    L4: 10,
    L5: 10,
    L6: 10,
    L7: 10,
  };
  let total = 0;
  let maxTotal = 0;
  for (const layer of layers) {
    const w = weights[layer.id] ?? 10;
    maxTotal += w;
    if (layer.status === "ok") total += w;
    else if (layer.status === "warn") total += w * 0.5;
  }
  return Math.round((total / maxTotal) * 100);
}

// ─── Route Handler ─────────────────────────────────────────────────────────────

export async function GET() {
  const session = await auth();
  if (!session || (session.user?.role !== "admin" && session.user?.role !== "platform_owner")) {
    return NextResponse.json({ error: "Forbidden — admin access required", code: "FORBIDDEN" }, { status: 403 });
  }

  const scanStart = Date.now();

  // Run all 7 layers in parallel
  const [l1, l2, l3, l4, l5, l6, l7] = await Promise.all([
    checkDatabase().catch((err): LayerResult => ({
      id: "L1", name: "Database", status: "error",
      checks: [{ name: "Layer failed", status: "error", detail: String(err) }],
      ms: 0, error: String(err),
    })),
    checkRegistry().catch((err): LayerResult => ({
      id: "L2", name: "Registry", status: "error",
      checks: [{ name: "Layer failed", status: "error", detail: String(err) }],
      ms: 0, error: String(err),
    })),
    checkAuthSecurity().catch((err): LayerResult => ({
      id: "L3", name: "Auth & Security", status: "error",
      checks: [{ name: "Layer failed", status: "error", detail: String(err) }],
      ms: 0, error: String(err),
    })),
    checkIntegrations().catch((err): LayerResult => ({
      id: "L4", name: "Integrations", status: "error",
      checks: [{ name: "Layer failed", status: "error", detail: String(err) }],
      ms: 0, error: String(err),
    })),
    checkMcpRuntime().catch((err): LayerResult => ({
      id: "L5", name: "MCP Runtime", status: "error",
      checks: [{ name: "Layer failed", status: "error", detail: String(err) }],
      ms: 0, error: String(err),
    })),
    checkIngestionPipeline().catch((err): LayerResult => ({
      id: "L6", name: "Ingestion Pipeline", status: "error",
      checks: [{ name: "Layer failed", status: "error", detail: String(err) }],
      ms: 0, error: String(err),
    })),
    checkEdgeRuntime().catch((err): LayerResult => ({
      id: "L7", name: "Edge Compatibility", status: "error",
      checks: [{ name: "Layer failed", status: "error", detail: String(err) }],
      ms: 0, error: String(err),
    })),
  ]);

  const layers = [l1, l2, l3, l4, l5, l6, l7];
  const score = computeScore(layers);
  const overallStatus: ScanReport["status"] =
    layers.some((l) => l.status === "error") ? "critical" :
      layers.some((l) => l.status === "warn") ? "degraded" :
        "healthy";

  const report: ScanReport = {
    status: overallStatus,
    score,
    layers,
    ts: new Date().toISOString(),
    durationMs: Date.now() - scanStart,
  };

  return NextResponse.json(report, {
    headers: {
      "Cache-Control": "no-store",
      "X-Scan-Score": String(score),
      "X-Scan-Status": overallStatus,
    },
  });
}
