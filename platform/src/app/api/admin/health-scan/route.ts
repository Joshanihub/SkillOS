/**
 * SkillOS Labs Inc bounded administrative health checks
 *
 * GET /api/admin/health-scan
 *
 * Admin-only endpoint for selected dependency, configuration, registry-shape,
 * and stored-data checks. It does not certify end-to-end workflows.
 *
 * Layers:
 *   L1 — Database connectivity & schema integrity
 *   L2 — Registry inventory and required metadata shape
 *   L3 — Auth & security surface (env vars, admin config, rate-limit store)
 *   L4 — External integrations (OpenAI, Anthropic, Resend, Paystack)
 *   L5 — MCP route reachability and workflow signing-key configuration
 *   L6 — Ingestion pipeline (Inngest, knowledge document health)
 *   L7 — Node runtime version, configuration presence, and sampled heap usage
 *
 * Each layer returns: { status: "ok" | "warn" | "error", checks: Check[], ms: number }
 * A healthy result applies only to passing live probes; partial checks are inconclusive.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWorkflowMcpSigningKeyConfigured } from "@/lib/workflow-mcp-auth";
import { getAllSkills } from "@/lib/skill-reader";
import { isAdminConfigVersioned, resolveAdminEmails, resolveAdminGitHubHandles } from "@/lib/admin-access";
import { getAdminIdentityHealth } from "@/lib/admin-identity-health";
import {
  HEALTH_SCAN_SCOPE,
  summarizeHealthScan,
  type HealthScanEvidence,
  type HealthScanStatus,
} from "@/lib/health-scan-contract";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const MCP_DISCOVERY_MAX_BYTES = 256 * 1024;

// ─── Types ───────────────────────────────────────────────────────────────────

type CheckStatus = "ok" | "warn" | "error";

interface Check {
  name: string;
  status: CheckStatus;
  detail: string;
  evidence?: HealthScanEvidence;
  ms?: number;
}

interface LayerResult {
  id: string;
  name: string;
  status: CheckStatus;
  checks: Check[];
  ms: number;
}

interface ScanReport {
  status: HealthScanStatus;
  scope: string;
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

async function probeUrl(url: string, options?: RequestInit): Promise<{ ok: boolean; status: number; ms: number }> {
  const start = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: "error", ...options });
    return { ok: res.ok, status: res.status, ms: Date.now() - start };
  } catch {
    return { ok: false, status: 0, ms: Date.now() - start };
  }
}

async function readBoundedJson(response: Response, maximumBytes: number): Promise<unknown> {
  const declaredBytes = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredBytes) && declaredBytes > maximumBytes) {
    throw new Error("Response exceeds the health probe size limit.");
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("Health probe response body is unavailable.");

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maximumBytes) {
      await reader.cancel();
      throw new Error("Response exceeds the health probe size limit.");
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(body)) as unknown;
}

// ─── Layer 1: Database ────────────────────────────────────────────────────────

async function checkDatabase(): Promise<LayerResult> {
  const start = Date.now();
  const checks: Check[] = [];

  try {
    // Basic connectivity
    const connStart = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    checks.push({ name: "Connectivity", status: "ok", detail: "SELECT 1 succeeded", evidence: "live", ms: Date.now() - connStart });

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
      checks.push({ name: "Schema: users", status: "error", detail: "users table unreachable", evidence: "live", ms: tableMs });
    } else {
      checks.push({ name: "Schema: users", status: "ok", detail: `${userCount} rows`, evidence: "live", ms: tableMs });
    }

    if (skillCount === null) {
      checks.push({ name: "Schema: skills", status: "warn", detail: "skills table unreachable (migration state not checked)", evidence: "live", ms: tableMs });
    } else {
      checks.push({ name: "Schema: skills", status: "ok", detail: `${skillCount} rows`, evidence: "live", ms: tableMs });
    }

    checks.push({
      name: "Schema: subscriptions",
      status: subCount !== null ? "ok" : "warn",
      detail: subCount !== null ? `${subCount} rows` : "table unreachable",
      evidence: "live",
      ms: tableMs,
    });

    checks.push({
      name: "Schema: connectors",
      status: connectorCount !== null ? "ok" : "warn",
      detail: connectorCount !== null ? `${connectorCount} rows` : "table unreachable",
      evidence: "live",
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
      evidence: "live",
      ms: latencyMs,
    });
  } catch (err) {
    console.warn("[admin-health-scan] database check failed", { errorType: err instanceof Error ? err.name : "unknown" });
    checks.push({ name: "Connectivity", status: "error", detail: "Database query failed. Inspect server logs for the failure stage.", evidence: "live" });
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
      name: "Registry entries loaded",
      status: total > 0 ? "ok" : "error",
      detail: `${total} registry entries loaded; this check does not assess skill quality or verification status.`,
      evidence: "static",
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
      evidence: "static",
    });

    // Required metadata shape only; this is not a semantic or SDS quality review.
    const malformed = skills.filter(
      (s) => !s.skillName || s.tier === undefined || !s.domain
    );
    checks.push({
      name: "Required registry metadata",
      status: malformed.length === 0 ? "ok" : malformed.length <= 3 ? "warn" : "error",
      detail: malformed.length === 0
        ? "All loaded entries have skill name, tier, and domain fields; component quality was not checked."
        : `${malformed.length} skills missing skillName/tier/domain`,
      evidence: "static",
    });

    // Domain coverage
    const domains = new Set(skills.map((s) => s.domain).filter(Boolean));
    checks.push({
      name: "Domain diversity",
      status: domains.size >= 10 ? "ok" : "warn",
      detail: `${domains.size} unique domains`,
      evidence: "static",
    });
  } catch (err) {
    console.warn("[admin-health-scan] registry check failed", { errorType: err instanceof Error ? err.name : "unknown" });
    checks.push({ name: "Registry load", status: "error", detail: "Registry source could not be loaded. Inspect server logs for the failure stage.", evidence: "live" });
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
    evidence: "configuration",
  });

  // Admin identity mode and both resolved allowlists; no identity values are returned.
  const adminIdentityHealth = getAdminIdentityHealth({
    configVersioned: isAdminConfigVersioned(),
    resolvedEmailCount: resolveAdminEmails().size,
    resolvedGitHubHandleCount: resolveAdminGitHubHandles().size,
  });
  checks.push({
    name: "Admin identity config",
    status: adminIdentityHealth.status,
    detail: adminIdentityHealth.detail,
    evidence: "configuration",
  });

  // Connector encryption key
  const connKey = process.env.CONNECTOR_ENCRYPTION_KEY;
  checks.push({
    name: "Connector encryption key",
    status: connKey && /^[0-9a-f]{64,}$/i.test(connKey) && connKey.length % 2 === 0 ? "ok" : "warn",
    detail: connKey ? "Key format appears configured; key value is not shown." : "CONNECTOR_ENCRYPTION_KEY not set",
    evidence: "configuration",
  });

  // AUTH_URL / NEXT_PUBLIC_URL
  const authUrl = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
  const publicUrl = process.env.NEXT_PUBLIC_URL;
  checks.push({
    name: "URL configuration",
    status: publicUrl ? "ok" : "warn",
    detail: `NEXT_PUBLIC_URL ${publicUrl ? "configured" : "not set"}; AUTH_URL ${authUrl ? "configured" : "not set"}. URL values are not shown.`,
    evidence: "configuration",
  });

  // Trust host (required for Vercel deployments)
  const trustHost = process.env.AUTH_TRUST_HOST;
  checks.push({
    name: "AUTH_TRUST_HOST",
    status: trustHost === "true" ? "ok" : "warn",
    detail: trustHost === "true" ? "Enabled in configuration." : "Not set in configuration; verify the deployment-specific requirement.",
    evidence: "configuration",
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
      evidence: "live",
      ms,
    });
  } else {
    checks.push({ name: "OpenAI API", status: "warn", detail: "OPENAI_API_KEY not set; dependent features may be unavailable.", evidence: "configuration" });
  }

  // Anthropic
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  checks.push({
    name: "Anthropic API",
    status: "warn",
    detail: anthropicKey ? "Credential present; provider connectivity was not tested." : "ANTHROPIC_API_KEY not set",
    evidence: "configuration",
  });

  // Gemini
  const geminiKey = process.env.GEMINI_API_KEY;
  checks.push({
    name: "Gemini API",
    status: "warn",
    detail: geminiKey ? "Credential present; provider connectivity was not tested." : "GEMINI_API_KEY not set",
    evidence: "configuration",
  });

  // Resend (email)
  const resendKey = process.env.RESEND_API_KEY;
  checks.push({
    name: "Resend (email)",
    status: "warn",
    detail: resendKey ? "Credential present; email delivery was not tested." : "RESEND_API_KEY not set — transactional email may be disabled",
    evidence: "configuration",
  });

  // Paystack
  const paystackKey = process.env.PAYSTACK_SECRET_KEY ?? process.env.PAYSTACK_API_KEY;
  const paystackEnabled = process.env.PAYSTACK_BILLING_ENABLED === "true";
  checks.push({
    name: "Paystack (billing)",
    status: paystackEnabled && !paystackKey ? "error" : "warn",
    detail: paystackKey
      ? `Credential present; billing is ${paystackEnabled ? "enabled" : "disabled"}; provider connectivity was not tested.`
      : "PAYSTACK_SECRET_KEY not set",
    evidence: "configuration",
  });

  // Tavily (search)
  const tavilyKey = process.env.TAVILY_API_KEY;
  checks.push({
    name: "Tavily (search)",
    status: "warn",
    detail: tavilyKey ? "Credential present; search connectivity was not tested." : "TAVILY_API_KEY not set — web search may be disabled",
    evidence: "configuration",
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

  const baseUrl = process.env.NEXT_PUBLIC_URL ?? process.env.PLATFORM_API_URL;
  let mcpUrl: URL | null = null;
  try {
    if (baseUrl) {
      const configuredBase = new URL(baseUrl);
      const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(configuredBase.hostname);
      if (
        !configuredBase.username && !configuredBase.password && !configuredBase.search && !configuredBase.hash &&
        (configuredBase.protocol === "https:" || (configuredBase.protocol === "http:" && localHost))
      ) {
        mcpUrl = new URL("/api/mcp", configuredBase.origin);
      }
    }
  } catch {
    mcpUrl = null;
  }

  if (!mcpUrl) {
    checks.push({
      name: "MCP transport endpoint",
      status: "warn",
      detail: "A safe platform base URL is not configured; transport reachability was not tested.",
      evidence: "configuration",
    });
  } else {
    const probeStart = Date.now();
    let status = 0;
    let isMcpGateway = false;
    try {
      const response = await fetch(mcpUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
      status = response.status;
      if (response.ok && response.headers.get("content-type")?.includes("application/json")) {
        const payload = await readBoundedJson(response, MCP_DISCOVERY_MAX_BYTES);
        if (typeof payload === "object" && payload !== null) {
          const gateway = payload as { service?: unknown; transport?: unknown; endpoints?: { rpc?: unknown } };
          isMcpGateway = gateway.service === "skillos-mcp-gateway" &&
            gateway.transport === "stateless-streamable-http" &&
            gateway.endpoints?.rpc === "/api/mcp";
        }
      }
    } catch {
      status = 0;
    }
    const ms = Date.now() - probeStart;
    checks.push({
      name: "MCP transport endpoint",
      status: isMcpGateway ? "ok" : "error",
      detail: isMcpGateway
        ? `MCP discovery responded (${ms}ms); authenticated tool execution was not tested.`
        : `MCP discovery returned HTTP ${status} or an unexpected gateway response (${ms}ms).`,
      evidence: "live",
      ms,
    });
  }

  // Workflow MCP requests use short-lived, owner-scoped tokens signed by Auth.js.
  const workflowMcpSigningReady = isWorkflowMcpSigningKeyConfigured();
  checks.push({
    name: "Workflow-scoped MCP authorization",
    status: workflowMcpSigningReady ? "ok" : process.env.WORKFLOW_EXECUTION_ENABLED === "true" ? "error" : "warn",
    detail: workflowMcpSigningReady ? "Signing key length is configured; owner-scoped tool calls were not tested." : "AUTH_SECRET or NEXTAUTH_SECRET must contain at least 32 bytes",
    evidence: "configuration",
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
    const [docCount, itemCount, failedItems] = await Promise.all([
      prisma.knowledgeDocument.count().catch(() => null),
      prisma.founderKnowledgeItem.count().catch(() => null),
      prisma.founderKnowledgeItem.count({ where: { ingestionStatus: "failed" } }).catch(() => null),
    ]);

    if (docCount === null) {
      checks.push({ name: "Knowledge documents", status: "error", detail: "Table query failed; stored-data state could not be checked.", evidence: "stored_data" });
    } else {
      checks.push({
        name: "Knowledge documents",
        status: "ok",
        detail: `${docCount} total documents`,
        evidence: "stored_data",
      });
    }

    if (itemCount === null || failedItems === null) {
      checks.push({
        name: "Ingestion item status",
        status: "error",
        detail: "Ingestion item counts could not be queried.",
        evidence: "stored_data",
      });
    } else if (itemCount === 0) {
      checks.push({
        name: "Ingestion item status",
        status: "warn",
        detail: "No ingestion items are stored; a failure rate cannot be measured.",
        evidence: "stored_data",
      });
    } else {
      const failRate = (failedItems / itemCount) * 100;
      checks.push({
        name: "Ingestion item status",
        status: failedItems === 0 ? "ok" : failRate < 10 ? "warn" : "error",
        detail: `${failedItems} failed items / ${itemCount} total ingestion items (${failRate.toFixed(1)}%).`,
        evidence: "stored_data",
      });
    }

    // Embedding provider selection has local fallbacks; credentials do not prove a live embedding call.
    const openaiKey = process.env.OPENAI_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;
    checks.push({
      name: "Embedding provider configuration",
      status: "warn",
      detail: openaiKey || geminiKey
        ? "External provider credential is present; live embedding generation was not tested. Local fallback is available."
        : "No external embedding credential is set; local deterministic embeddings are selected.",
      evidence: "configuration",
    });

    // Inngest env
    const inngestKey = process.env.INNGEST_EVENT_KEY;
    const inngestSignKey = process.env.INNGEST_SIGNING_KEY;
    checks.push({
      name: "Inngest config",
      status: "warn",
      detail: inngestKey && inngestSignKey
        ? "Event and signing keys are configured; event delivery was not tested."
        : `Missing: ${[!inngestKey && "INNGEST_EVENT_KEY", !inngestSignKey && "INNGEST_SIGNING_KEY"].filter(Boolean).join(", ")}`,
      evidence: "configuration",
    });
  } catch (err) {
    console.warn("[admin-health-scan] ingestion check failed", { errorType: err instanceof Error ? err.name : "unknown" });
    checks.push({ name: "Ingestion pipeline", status: "error", detail: "Stored-data check failed. Inspect server logs for the failure stage.", evidence: "stored_data" });
  }

  return {
    id: "L6",
    name: "Ingestion Pipeline",
    status: layerStatus(checks),
    checks,
    ms: Date.now() - start,
  };
}

// ─── Layer 7: Node Runtime ────────────────────────────────────────────────────

async function checkNodeRuntime(): Promise<LayerResult> {
  const start = Date.now();
  const checks: Check[] = [];

  // Node.js version
  const nodeVersion = process.version;
  const [major] = nodeVersion.replace("v", "").split(".").map(Number);
  const requiredNodeMajor = 24;
  checks.push({
    name: "Node.js version",
    status: major === requiredNodeMajor ? "ok" : "error",
    detail: `${nodeVersion} (package engine requires ${requiredNodeMajor}.x)`,
    evidence: "live",
  });

  // Critical env var coverage
  const criticalVars = [
    "DATABASE_URL",
    "NEXT_PUBLIC_URL",
    "ADMIN_GITHUB_HANDLES",
    "CONNECTOR_ENCRYPTION_KEY",
  ];
  const missingCritical = criticalVars.filter((v) => !process.env[v]);
  const authSecretPresent = Boolean(process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET);
  checks.push({
    name: "Critical env coverage",
    status: missingCritical.length === 0 && authSecretPresent ? "ok" : "warn",
    detail: missingCritical.length === 0 && authSecretPresent
      ? `Required runtime configuration is present (${criticalVars.length + 1} checks)`
      : `Missing: ${[...missingCritical, ...(!authSecretPresent ? ["AUTH_SECRET or NEXTAUTH_SECRET"] : [])].join(", ")}`,
    evidence: "configuration",
  });

  // Optional but recommended vars
  const optionalVars = ["RESEND_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "INNGEST_EVENT_KEY"];
  const missingOptional = optionalVars.filter((v) => !process.env[v]);
  if (!process.env.PAYSTACK_SECRET_KEY && !process.env.PAYSTACK_API_KEY) {
    missingOptional.push("PAYSTACK_SECRET_KEY");
  }
  checks.push({
    name: "Optional env coverage",
    status: missingOptional.length === 0 ? "ok" : "warn",
    detail: missingOptional.length === 0
      ? "All optional integration keys set"
      : `Missing (${missingOptional.length}): ${missingOptional.join(", ")}`,
    evidence: "configuration",
  });

  // Memory baseline
  if (typeof process !== "undefined" && process.memoryUsage) {
    const mem = process.memoryUsage();
    const heapMb = Math.round(mem.heapUsed / 1024 / 1024);
    checks.push({
      name: "Heap usage",
      status: heapMb < 256 ? "ok" : heapMb < 512 ? "warn" : "error",
      detail: `${heapMb}MB heap used`,
      evidence: "live",
    });
  }

  return {
    id: "L7",
    name: "Node Runtime",
    status: layerStatus(checks),
    checks,
    ms: Date.now() - start,
  };
}

// ─── Route Handler ─────────────────────────────────────────────────────────────

export async function GET() {
  const session = await auth();
  if (!session || (session.user?.role !== "admin" && session.user?.role !== "platform_owner")) {
    return NextResponse.json({ error: "Forbidden — admin access required", code: "FORBIDDEN" }, { status: 403 });
  }

  const scanStart = Date.now();

  // Run all 7 layers in parallel
  const checks = [
    ["L1", "Database", checkDatabase()],
    ["L2", "Registry", checkRegistry()],
    ["L3", "Auth & Security", checkAuthSecurity()],
    ["L4", "Integrations", checkIntegrations()],
    ["L5", "MCP Runtime", checkMcpRuntime()],
    ["L6", "Ingestion Pipeline", checkIngestionPipeline()],
    ["L7", "Node Runtime", checkNodeRuntime()],
  ] as const;
  const layers = await Promise.all(checks.map(async ([id, name, check]) => {
    try {
      return await check;
    } catch (err) {
      console.warn("[admin-health-scan] layer failed", {
        layer: id,
        errorType: err instanceof Error ? err.name : "unknown",
      });
      return {
        id,
        name,
        status: "error" as const,
        checks: [{ name: "Layer failed", status: "error" as const, detail: "The check failed. Inspect server logs for the failure stage.", evidence: "live" as const }],
        ms: 0,
      };
    }
  }));
  const overallStatus = summarizeHealthScan(layers.flatMap((layer) => layer.checks));

  const report: ScanReport = {
    status: overallStatus,
    scope: HEALTH_SCAN_SCOPE,
    layers,
    ts: new Date().toISOString(),
    durationMs: Date.now() - scanStart,
  };

  return NextResponse.json(report, {
    headers: {
      "Cache-Control": "no-store",
      "X-Scan-Status": overallStatus,
    },
  });
}
