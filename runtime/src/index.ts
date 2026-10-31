#!/usr/bin/env node
/**
 * SkillOS Labs Inc MCP Runtime — Main Entry Point
 *
 * Initializes the McpServer, registers the runtime tools, connects via stdio.
 * Uses the high-level McpServer API from @modelcontextprotocol/sdk.
 *
 * IMPORTANT: Never use console.log() in an stdio MCP server — it corrupts
 * the JSON-RPC stream. All logging goes to stderr (console.error / process.stderr.write).
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { detectComponents, extractSDSSection, hasValidSkillMetadata, loadRegistry, resolveRegistryRoot, resolveSkillAccessLevel } from "./skill-loader.js";
import { validateSDS, enforceSDSCompliance } from "./sds-validator.js";
import { fetchCloudProjectRules, formatProjectRulesSection, MAX_PROJECT_RULES_BYTES, ProjectRulesUnavailableError } from "./project-rules.js";
import { chainSkillsInputSchema } from "./chain-skills-schema.js";
import { ParsedSkill, SkillMetadata, SkillRegistry, SessionContext } from "./types.js";
import { registerPassportTools } from "./passport-tools.js";

const RUNTIME_VERSION = "3.0.3";

// ─── Resolve the registry root (canonical monorepo root or packaged bundle) ───

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REGISTRY_ROOT = resolveRegistryRoot(__dirname);

// Helper to recursively find SkillOS Labs Inc.rules.yaml upward from startDir
async function findProjectRules(currDir: string): Promise<string | null> {
  const possiblePaths = [
    path.join(currDir, "SkillOS Labs Inc.rules.yaml"),
    path.join(currDir, ".SkillOS Labs Incrules"),
  ];

  for (const p of possiblePaths) {
    let stat;
    try {
      stat = await fs.stat(p);
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    if (stat.size > MAX_PROJECT_RULES_BYTES) {
      throw new ProjectRulesUnavailableError(`Local project rules exceed ${MAX_PROJECT_RULES_BYTES} bytes. Reduce the file size before activating a skill.`);
    }
    try {
      return await fs.readFile(p, "utf-8");
    } catch {
      throw new ProjectRulesUnavailableError("Local project rules could not be read. No skill prompt was returned.");
    }
  }

  const parentDir = path.dirname(currDir);
  if (parentDir === currDir) {
    return null; // Reached system root
  }
  return findProjectRules(parentDir);
}

// ─── Initialize MCP Server ───────────────────────────────────────────────────

export const server = new McpServer(
  {
    name: "skillos-runtime",
    version: RUNTIME_VERSION,
  },
  {
    capabilities: {
      tools: { listChanged: true },
      prompts: { listChanged: true },
      resources: { subscribe: true, listChanged: true },
      logging: {},
    },
  }
);

// ─── Registry (loaded once on startup) ───────────────────────────────────────

export let registry: SkillRegistry = new Map();

/**
 * initRegistry — load skill registry from filesystem or platform API.
 * Called once at startup by both the stdio (main) and HTTP (http-server) entry points.
 */
export async function initRegistry(registryRoot: string): Promise<void> {
  // Check if local registry directory exists
  let localRegistry: SkillRegistry | null = null;
  try {
    const fsExists = await fs.access(registryRoot).then(() => true).catch(() => false);
    if (fsExists) {
      localRegistry = await loadRegistry(registryRoot);
    }
  } catch { }

  // If local registry has skills, use it; otherwise hydrate from Platform API
  if (localRegistry && localRegistry.size > 0) {
    registry = localRegistry;
  } else if (PLATFORM_API_URL) {
    const apiRegistry = await loadRegistryFromAPI();
    registry = apiRegistry ?? (localRegistry ?? new Map());
  } else {
    registry = localRegistry ?? new Map();
  }

  const skillCount = [...registry.keys()].filter(k => !k.includes("@")).length;
  const archivedCount = [...registry.keys()].filter(k => k.includes("@")).length;

  process.stderr.write(
    `[SkillOS Labs Inc Runtime v${RUNTIME_VERSION}] Registry loaded\n` +
    `  Active skills:   ${skillCount}\n` +
    `  Archived skills: ${archivedCount}\n` +
    `  Registry root:   ${registryRoot}\n`
  );
}

// Active sessions for chain_skills
const sessions = new Map<string, SessionContext>();

// ─── Entitlement Gate (Platform API) ─────────────────────────────────────────
// Validates an API key against the platform and checks plan entitlements.
// Non-blocking when PLATFORM_API_URL is not set (open-source / self-hosted mode).

// Remote entitlement checks are opt-in. An unset URL keeps the bundled runtime local.
const PLATFORM_API_URL = process.env.PLATFORM_API_URL?.trim() || undefined;

interface EntitlementResponse {
  allowed: boolean;
  reason?: string;
  remaining?: number;
  resetAt?: string;
  warningMessage?: string;
  upgradeUrl?: string;
}

function unavailableEntitlement(accessLevel: string): EntitlementResponse {
  // This helper is only used after a configured platform could not verify the
  // request. Offline ordinary access is handled before any network request.
  return {
    allowed: false,
    reason: "entitlement_unavailable",
    upgradeUrl: "https://founderskillos.xyz/pricing",
  };
}

async function checkPlatformEntitlement(
  apiKey: string | undefined,
  skillName: string,
  accessLevel: string // "ordinary" | "premium" | "enterprise_only"
): Promise<EntitlementResponse> {
  // If no platform URL configured → open/self-hosted mode, allow all ordinary skills
  if (!PLATFORM_API_URL) {
    if (accessLevel === "ordinary") return { allowed: true };
    return {
      allowed: false,
      reason: "no_platform",
      upgradeUrl: "https://founderskillos.xyz/pricing",
    };
  }

  if (!apiKey) {
    return {
      allowed: false,
      reason: "authentication_required",
      upgradeUrl: "https://founderskillos.xyz/pricing",
    };
  }

  try {
    const resp = await fetch(`${PLATFORM_API_URL}/api/entitlements/check`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({ skillName, accessLevel }),
      signal: AbortSignal.timeout(3000), // 3s timeout — never block the MCP stream
    });

    if (!resp.ok) {
      process.stderr.write(`[SkillOS Labs Inc] Entitlement check HTTP ${resp.status} — paid access denied\n`);
      return unavailableEntitlement(accessLevel);
    }

    return (await resp.json()) as EntitlementResponse;
  } catch (err) {
    process.stderr.write(`[SkillOS Labs Inc] Entitlement check failed: ${err}. Paid access denied.\n`);
    return unavailableEntitlement(accessLevel);
  }
}

// ─── Optional: Load Registry from Platform API ────────────────────────────────
// When PLATFORM_API_URL is configured, hydrate the in-memory registry from the
// platform's read-cache (the Skill table) instead of reading raw .md files.
// This allows the MCP server to reflect any changes made via the Skill Studio
// without needing access to the local filesystem.
// Falls back to local filesystem if the API is unavailable.

async function loadRegistryFromAPI(): Promise<SkillRegistry | null> {
  const apiKey = process.env.SKILLOS_API_KEY;
  if (!PLATFORM_API_URL || !apiKey) {
    process.stderr.write("[SkillOS Labs Inc] SKILLOS_API_KEY is not set — using the bundled registry\n");
    return null;
  }
  try {
    const resp = await fetch(`${PLATFORM_API_URL}/api/skills`, {
      headers: { "Authorization": `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) {
      process.stderr.write(`[SkillOS Labs Inc] Platform API returned HTTP ${resp.status} — falling back to local filesystem\n`);
      return null;
    }
    const skills: Array<Record<string, any>> = await resp.json();
    const registry: SkillRegistry = new Map();
    for (const s of skills) {
      // Parse the fetched body; never synthesize component presence.
      if (typeof s.skillName !== "string" || typeof s.content !== "string" || s.content.length === 0) continue;
      const parsed: ParsedSkill = {
        metadata: {
          skill_name: s.skillName,
          display_name: s.displayName,
          version: s.version,
          tier: s.tier as 0 | 1 | 2 | 3 | 4,
          status: (s.status ?? "experimental") as SkillMetadata["status"],
          domain: s.domain,
          subdomain: s.subdomain ?? "",
          temperature_mode: "balanced" as const,
          access_level: resolveSkillAccessLevel(s.accessLevel, Number(s.tier)),
          compatible_with: [],
          dependencies: [],
          license: s.license ?? "MIT",
          created: "",
          last_reviewed: "",
          languages: [],
          platforms: [],
          confidence_threshold: 0.8,
          maintainer: "",
          contributors: [],
        },
        raw_content: s.content,
        file_path: s.filePath,
        is_archived: false,
        components: detectComponents(s.content, hasValidSkillMetadata(s.content)),
        collaboration_contract_raw: extractSDSSection(s.content, "collaboration_contract"),
        validation_record_raw: extractSDSSection(s.content, "validation_record"),
      };
      registry.set(s.skillName, parsed);
    }
    process.stderr.write(`[SkillOS Labs Inc] Loaded ${registry.size} skills from platform API\n`);
    return registry;
  } catch (err) {
    process.stderr.write(`[SkillOS Labs Inc] Could not reach platform API: ${err} — falling back to local filesystem\n`);
    return null;
  }
}

// ─── Helper: Format skill summary for list output ────────────────────────────

function formatSkillSummary(skill: ParsedSkill): string {
  const validation = validateSDS(skill);
  const sdsStatus = validation.valid
    ? "✅ Required metadata and section headings present; content is not independently reviewed"
    : `⚠️ Missing required sections: ${validation.missing_components.join(", ")}`;
  const warnings = validation.warnings.length > 0 ? `\n  ⚠ ${validation.warnings.join("\n  ⚠ ")}` : "";

  return [
    `**${skill.metadata.display_name}** (${skill.metadata.skill_name})`,
    `  Version: ${skill.metadata.version} | Tier: ${skill.metadata.tier} | Status: ${skill.metadata.status}`,
    `  Domain: ${skill.metadata.domain}`,
    `  ${sdsStatus}${warnings}`,
    `  Compatible with: ${skill.metadata.compatible_with?.join(", ") || "standalone"}`,
  ].join("\n");
}

// ─── Tool 1: list_skills ─────────────────────────────────────────────────────

server.tool(
  "list_skills",
  "List locally available SkillOS Labs Inc skills. Filter by tier (0-4) or domain keyword. Returns readable text and structuredContent.skills/total for machine-readable clients. Shows required SDS section-heading presence, not content quality or independent review.",
  {
    tier: z.number().int().min(0).max(4).optional().describe(
      "Filter by tier (0=Foundational, 1=Domain, 2=Technology, 3=Pattern, 4=Orchestration). Omit for all tiers."
    ),
    domain: z.string().optional().describe(
      "Filter by domain keyword (case-insensitive). E.g. 'security', 'mobile', 'database'."
    ),
    include_archived: z.boolean().optional().default(false).describe(
      "Include archived (superseded) skill versions. Default: false."
    ),
  },
  { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false, title: "List Skills" },
  async ({ tier, domain, include_archived }) => {
    const activeSkills = [...registry.entries()]
      .filter(([, skill]) => {
        // Filter out archived unless explicitly requested
        if (!include_archived && skill.is_archived) return false;
        if (tier !== undefined && skill.metadata.tier !== tier) return false;
        if (domain && !skill.metadata.domain.toLowerCase().includes(domain.toLowerCase())) return false;
        return true;
      })
      .map(([, skill]) => skill);

    if (activeSkills.length === 0) {
      return {
        structuredContent: {
          total: 0,
          skills: [],
          filters: { tier: tier ?? null, domain: domain ?? null, include_archived },
        },
        content: [{
          type: "text",
          text: "No skills found matching your filters. Try `list_skills` with no filters to see all available skills.",
        }],
      };
    }

    const byTier: Record<number, ParsedSkill[]> = {};
    for (const skill of activeSkills) {
      const t = skill.metadata.tier;
      if (!byTier[t]) byTier[t] = [];
      byTier[t].push(skill);
    }

    const tierLabels: Record<number, string> = {
      0: "Tier 0 — Foundational",
      1: "Tier 1 — Domain Specialists",
      2: "Tier 2 — Technology Experts",
      3: "Tier 3 — Pattern Specialists",
      4: "Tier 4 — Orchestration",
    };

    const output: string[] = [
      `# SkillOS Labs Inc Registry — ${activeSkills.length} skill(s)${tier !== undefined ? ` (Tier ${tier})` : ""}${domain ? ` matching "${domain}"` : ""}\n`,
    ];

    for (const [t, skills] of Object.entries(byTier).sort()) {
      output.push(`## ${tierLabels[Number(t)] || `Tier ${t}`}\n`);
      for (const skill of skills) {
        output.push(formatSkillSummary(skill));
        output.push("");
      }
    }

    output.push(`---`);
    output.push(`To activate a skill: use \`activate_skill\` with the skill_name shown above.`);
    output.push(`To see detailed info: use \`get_skill_info\` with the skill_name.`);

    const structuredSkills = activeSkills.map((skill) => ({
      skill_name: skill.metadata.skill_name,
      display_name: skill.metadata.display_name,
      version: skill.metadata.version,
      status: skill.metadata.status,
      tier: skill.metadata.tier,
      domain: skill.metadata.domain,
      subdomain: skill.metadata.subdomain,
      access_level: skill.metadata.access_level,
      is_archived: skill.is_archived,
      components: skill.components,
    }));

    return {
      content: [{ type: "text", text: output.join("\n") }],
      structuredContent: {
        total: structuredSkills.length,
        skills: structuredSkills,
        filters: { tier: tier ?? null, domain: domain ?? null, include_archived },
      },
    };
  }
);

// ─── Tool 2: activate_skill ──────────────────────────────────────────────────

server.tool(
  "activate_skill",
  "Activate a SkillOS Labs Inc skill. Activation checks required metadata and SDS section headings; it does not independently verify skill claims, safety, or effectiveness.",
  {
    skill_name: z.string().describe(
      "The skill_name from list_skills (e.g., 'software_architect', 'mobile_specialist')"
    ),
    version: z.string().optional().describe(
      "Specific version to activate (e.g., '1.0.0'). Defaults to the latest stable version."
    ),
    archive: z.boolean().optional().default(false).describe(
      "Set to true to activate an archived (older) version. Requires version to also be specified."
    ),
    temperature_override: z.enum(["conservative", "balanced", "creative"]).optional().describe(
      "Override the skill's default temperature mode. Conservative for high-stakes domains, creative for prototyping."
    ),
    api_key: z.string().optional().describe(
      "SkillOS Labs Inc platform API key (sk-os_...). Required to access premium or enterprise-only skills. Free-tier skills work without a key."
    ),
  },
  { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false, title: "Activate Skill" },
  async ({ skill_name, version, archive, temperature_override, api_key }) => {
    // Determine registry key
    let registryKey = skill_name;
    if (archive && version) {
      registryKey = `${skill_name}@${version}`;
    }

    const skill = registry.get(registryKey);
    if (!skill) {
      // Provide helpful suggestions
      const suggestions = [...registry.keys()]
        .filter(k => !k.includes("@") && k.includes(skill_name.split("_")[0]))
        .slice(0, 3);
      const hint = suggestions.length > 0
        ? `\n\nDid you mean one of: ${suggestions.join(", ")}?`
        : `\n\nRun \`list_skills\` to see all available skill names.`;
      return {
        content: [{
          type: "text",
          text: `❌ Skill '${registryKey}' not found in the registry.${hint}`,
        }],
        isError: true,
      };
    }

    // Enforce SDS compliance — throws SDSValidationError if invalid
    try {
      enforceSDSCompliance(skill);
    } catch (err) {
      const error = err as Error;
      return {
        content: [{
          type: "text",
          text: `❌ SDS Structure Check Failed\n\n${error.message}\n\nThis skill cannot be activated until its required metadata and all 12 SDS section headings are present. This structural check does not establish content quality or safety.`,
        }],
        isError: true,
      };
    }

    const validation = validateSDS(skill);
    let localRules: string | null;
    let accountRules;
    try {
      localRules = await findProjectRules(process.cwd());
      accountRules = await fetchCloudProjectRules(api_key, PLATFORM_API_URL);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Project rules could not be loaded.";
      return { content: [{ type: "text", text: `❌ Project rules unavailable. ${message}` }], isError: true };
    }

    // ── Entitlement gate and one-time quota consumption ───────────────────
    // Do this after local artifact validation and before returning its content.
    const skillAccessLevel = skill.metadata.access_level;
    const entitlement = await checkPlatformEntitlement(api_key, skill_name, skillAccessLevel);

    if (!entitlement.allowed) {
      const reason = entitlement.reason;
      const resetMsg = entitlement.resetAt
        ? `\nYour quota resets at ${new Date(entitlement.resetAt).toUTCString()}.`
        : "";
      const upgradeMsg = entitlement.upgradeUrl
        ? `\nUpgrade your plan: ${entitlement.upgradeUrl}`
        : "";

      const reasonText =
        reason === "plan_insufficient"
          ? `This skill requires a higher plan. ${upgradeMsg}`
          : reason === "rate_limit_exceeded"
            ? `Daily rate limit reached.${resetMsg} ${upgradeMsg}`
            : reason === "no_platform"
              ? `Premium skills require a SkillOS Labs Inc platform subscription. ${upgradeMsg}`
              : reason === "authentication_required"
                ? `A SkillOS API key is required when PLATFORM_API_URL is configured. ${upgradeMsg}`
                : reason === "entitlement_unavailable"
                  ? `Access could not be verified. No activation was performed; retry when the platform is available. ${upgradeMsg}`
                  : `Access denied: ${reason}.`;

      return {
        content: [{
          type: "text",
          text: `🔒 **SkillOS Labs Inc Entitlement Check Failed**\n\n${reasonText}\n\nOffline ordinary skills remain available when PLATFORM_API_URL is unset.`,
        }],
        isError: true,
      };
    }

    const quotaWarning = entitlement.warningMessage
      ? `\n\n> ⚠️ **Quota Notice:** ${entitlement.warningMessage}\n`
      : "";
    const effectiveTemperature = temperature_override || skill.metadata.temperature_mode;

    const warnings = validation.warnings.length > 0
      ? `\n\n⚠️ **Warnings:**\n${validation.warnings.map(w => `- ${w}`).join("\n")}`
      : "";

    const ruleDocuments = [
      ...(accountRules ? [accountRules] : []),
      ...(localRules ? [{ content: localRules, updatedAt: null, source: "workspace" as const }] : []),
    ];
    const rulesSection = formatProjectRulesSection(ruleDocuments);

    const activationPrompt = [
      `# SkillOS Labs Inc Skill Activated: ${skill.metadata.display_name} v${skill.metadata.version}`,
      ``,
      `**Temperature Mode:** ${effectiveTemperature}`,
      `**Tier:** ${skill.metadata.tier} | **Domain:** ${skill.metadata.domain}`,
      `**SDS structure:** ✅ Required metadata and all 12 section headings are present; content and claims have not been independently reviewed.`,
      warnings,
      quotaWarning,
      ``,
      `---`,
      ``,
      `The following skill definition is now active. The model operates under this identity, decision engine, constraint matrix, and quality gates for all subsequent responses in this session.`,
      ``,
      `---`,
      ``,
      skill.raw_content,
      rulesSection,
    ].join("\n");

    return { content: [{ type: "text", text: activationPrompt }] };
  }
);

// ─── Tool 3: get_skill_info ──────────────────────────────────────────────────

server.tool(
  "get_skill_info",
  "Get detailed information about a skill including its Collaboration Contract (typed I/O), validation status, and SDS compliance report. Use this to plan workflows before activating skills.",
  {
    skill_name: z.string().describe(
      "The skill_name to inspect (e.g., 'backend_specialist')"
    ),
  },
  { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false, title: "Get Skill Info" },
  async ({ skill_name }) => {
    const skill = registry.get(skill_name);
    if (!skill) {
      return {
        content: [{
          type: "text",
          text: `❌ Skill '${skill_name}' not found. Run \`list_skills\` to see all available skills.`,
        }],
        isError: true,
      };
    }

    const validation = validateSDS(skill);
    const complianceLines = Object.entries(skill.components).map(([key, present]) => {
      const label = key.replace(/_/g, " ");
      return `  ${present ? "✅" : "❌"} ${label}`;
    });

    const output = [
      `# ${skill.metadata.display_name} v${skill.metadata.version}`,
      ``,
      `## Metadata`,
      `- **Skill Name:** \`${skill.metadata.skill_name}\``,
      `- **Tier:** ${skill.metadata.tier}`,
      `- **Access Level:** ${skill.metadata.access_level}`,
      `- **Status:** ${skill.metadata.status}`,
      `- **Domain:** ${skill.metadata.domain}`,
      `- **Subdomain:** ${skill.metadata.subdomain}`,
      `- **Temperature Mode:** ${skill.metadata.temperature_mode}`,
      `- **Compatible With:** ${skill.metadata.compatible_with?.join(", ") || "standalone"}`,
      `- **Dependencies:** ${skill.metadata.dependencies?.join(", ") || "none"}`,
      `- **License:** ${skill.metadata.license}`,
      `- **Last Reviewed:** ${skill.metadata.last_reviewed}`,
      ``,
      `## SDS Structure Report (metadata plus 12 required section headings)`,
      validation.valid
        ? `✅ **Required metadata and section headings are present. Content and claims are not independently verified.**`
        : `❌ **${validation.missing_components.length} required SDS components are missing — activation is blocked.**`,
      ...complianceLines,
      ``,
      ...(validation.warnings.length > 0
        ? [`## Warnings`, ...validation.warnings.map(w => `⚠️ ${w}`), ``]
        : []),
      `## Collaboration Contract (Component 12)`,
      skill.collaboration_contract_raw || "_Collaboration Contract not found in this skill._",
      ``,
      `## Validation Record Summary (Component 13)`,
      skill.validation_record_raw
        ? skill.validation_record_raw.slice(0, 800) + (skill.validation_record_raw.length > 800 ? "\n...(truncated)" : "")
        : "_Validation Record not found in this skill._",
      ``,
      `---`,
      `To activate: \`activate_skill({ skill_name: "${skill_name}" })\``,
      `To use in a workflow: \`chain_skills({ workflow: ["...", "${skill_name}", "..."], initial_context: "..." })\``,
    ].join("\n");

    return { content: [{ type: "text", text: output }] };
  }
);

class StepTimeoutError extends Error {
  constructor(public step: number) {
    super("Chain execution timed out");
    this.name = "StepTimeoutError";
  }
}

async function withStepTimeout<T>(promise: Promise<T>, ms: number, step: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new StepTimeoutError(step)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timer!);
  }
}

server.tool(
  "chain_skills",
  "Validate access to a sequence of skills and assemble them into a prompt package. This tool does not invoke a model or execute workflow steps; the connected client/model must follow the returned instructions.",
  chainSkillsInputSchema,
  { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false, title: "Chain Skills" },
  async ({ workflow, initial_context, temperature_override, api_key, permission_scope, handoff_constraints }) => {
    // Validate every referenced skill has required metadata and sections before starting.
    const validationErrors: string[] = [];
    const skillsInChain: ParsedSkill[] = [];

    try {
      for (let i = 0; i < workflow.length; i++) {
        const skillName = workflow[i];
        const stepNumber = i + 1;
        const skill = registry.get(skillName);
        if (!skill) {
          validationErrors.push(`Skill '${skillName}' not found in the registry.`);
          continue;
        }
        const validation = validateSDS(skill);
        if (!validation.valid) {
          validationErrors.push(
            `Skill '${skillName}' is missing required SDS components: ${validation.missing_components.join(", ")}.`
          );
          continue;
        }
        // Entitlement gate per skill in chain with bounded 30s timeout
        const accessLevel = skill.metadata.access_level;
        const entitlement = await withStepTimeout(
          checkPlatformEntitlement(api_key, skillName, accessLevel),
          30000,
          stepNumber
        );
        if (!entitlement.allowed) {
          validationErrors.push(
            `Skill '${skillName}' (${accessLevel}) — access denied: ${entitlement.reason ?? "plan_insufficient"}. ${entitlement.upgradeUrl ? `Upgrade: ${entitlement.upgradeUrl}` : ""
            }`
          );
          continue;
        }
        skillsInChain.push(skill);
      }
    } catch (err: unknown) {
      if (err instanceof StepTimeoutError) {
        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              error: "Skill entitlement verification timed out before a prompt package was generated; no workflow steps were executed.",
              code: "CHAIN_TIMEOUT",
              step: err.step,
            }, null, 2),
          }],
          isError: true,
        };
      }
      throw err;
    }

    if (validationErrors.length > 0) {
      return {
        content: [{
          type: "text",
          text: [
            `❌ Workflow prompt validation failed. Fix these issues before generating the prompt package:`,
            ...validationErrors.map(e => `  - ${e}`),
          ].join("\n"),
        }],
        isError: true,
      };
    }

    // Assemble a prompt package for a connected model; this runtime does not execute it.
    const chainOutput: string[] = [
      `# SkillOS Labs Inc Multi-Skill Workflow`,
      ``,
      `**Execution status:** Prompt package only. This tool did not invoke a model or execute any skill step.`,
      ``,
      `**Workflow:** ${workflow.join(" → ")}`,
      `**Total Steps:** ${skillsInChain.length}`,
      ``,
      `---`,
      ``,
      `## Initial Context`,
      initial_context,
      ``,
      `---`,
      ``,
    ];

    if (permission_scope && permission_scope.length > 0) {
      chainOutput.push(`## Active Permission Scope`);
      chainOutput.push(`Every skill in this workflow is constrained by: ${permission_scope.join(", ")}`);
      chainOutput.push(``);
    }

    if (handoff_constraints && handoff_constraints.length > 0) {
      chainOutput.push(`## Behavioral Handoff Constraints`);
      handoff_constraints.forEach(c => chainOutput.push(`- ${c}`));
      chainOutput.push(``);
    }

    chainOutput.push(
      `## Instructions for the Connected Model`,
      ``,
      `Execute each skill in the workflow sequence below. For each step:`,
      `1. Operate fully under that skill's identity, decision engine, and quality gates.`,
      `2. Produce structured output as defined in the skill's Output Templates.`,
      `3. At the end of each step, explicitly surface the **handoff fields** from the skill's Collaboration Contract that the next skill requires.`,
      `4. Carry forward all regional context, permission scopes, and compliance requirements identified in any previous step.`,
      `5. Tag all empirical assertions with explicit provenance per AOPS v1.0 ([PROVENANCE: LIVE_RETRIEVAL], [PROVENANCE: KNOWLEDGE_SYNTHESIS], [PROVENANCE: BENCHMARK_AUTHORED], or [PROVENANCE: INCONCLUSIVE]).`,
      ``,
      `---`,
      ``
    );

    for (let i = 0; i < skillsInChain.length; i++) {
      const skill = skillsInChain[i];
      const effectiveTemp = temperature_override || skill.metadata.temperature_mode;
      const isLast = i === skillsInChain.length - 1;

      chainOutput.push(`## Step ${i + 1} of ${skillsInChain.length}: ${skill.metadata.display_name}`);
      chainOutput.push(``);
      chainOutput.push(`**Temperature Mode:** ${effectiveTemp}`);
      chainOutput.push(`**Receives from:** ${i === 0 ? "Initial Context" : skillsInChain[i - 1].metadata.display_name}`);
      if (!isLast) {
        chainOutput.push(`**Hands off to:** ${skillsInChain[i + 1].metadata.display_name}`);
      }
      chainOutput.push(``);

      // Embed the skill definition
      chainOutput.push(`<skill_definition skill="${skill.metadata.skill_name}" step="${i + 1}">`);
      chainOutput.push(skill.raw_content);
      chainOutput.push(`</skill_definition>`);
      chainOutput.push(``);

      if (!isLast) {
        chainOutput.push(`> **After completing Step ${i + 1}:** Output your results, then explicitly list the handoff fields from Component 12 (Collaboration Contract) that Step ${i + 2} requires.`);
        chainOutput.push(``);
        chainOutput.push(`---`);
        chainOutput.push(``);
      }
    }

    chainOutput.push(`---`);
    chainOutput.push(`*Prompt package assembled by SkillOS Labs Inc Runtime v3.0.3 · MIT License*`);

    return { content: [{ type: "text", text: chainOutput.join("\n") }] };
  }
);

// ─── Tool 5: create_workflow ─────────────────────────────────────────────────

server.tool(
  "create_workflow",
  "Design an optimal multi-skill workflow for a given task. Returns a recommended skill sequence with rationale, handoff fields, and estimated complexity — without activating any skills.",
  {
    task: z.string().describe(
      "Describe the task or project you need help with. Be as specific as possible about the technology stack, scale, constraints, and deliverables."
    ),
    max_steps: z.number().int().min(2).max(6).optional().default(4).describe(
      "Maximum number of skills in the workflow (2-6). Default: 4."
    ),
    prefer_tier: z.number().int().min(0).max(4).optional().describe(
      "Prefer skills at or above this tier level. Omit to let the router decide."
    ),
  },
  { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false, title: "Create Workflow" },
  async ({ task, max_steps, prefer_tier }) => {
    const allSkills = [...registry.entries()]
      .filter(([key, skill]) => !key.includes("@") && !skill.is_archived)
      .map(([, skill]) => skill);

    // Simple keyword-based routing (deterministic, no LLM call)
    const DOMAIN_SIGNALS: Record<string, string[]> = {
      software_architect: ["architecture", "design", "system", "scale", "microservice", "monolith", "api"],
      backend_specialist: ["backend", "server", "api", "rest", "grpc", "endpoint", "service"],
      frontend_specialist: ["frontend", "ui", "ux", "css", "html", "component", "responsive"],
      react_expert: ["react", "component", "hooks", "state", "jsx", "tsx"],
      nextjs_expert: ["next.js", "nextjs", "app router", "ssr", "rsc", "server component"],
      typescript_specialist: ["typescript", "types", "generics", "type safety"],
      nodejs_expert: ["node", "nodejs", "express", "fastify", "event loop", "streams"],
      python_specialist: ["python", "django", "fastapi", "asyncio", "flask"],
      database_specialist: ["database", "schema", "orm", "prisma", "drizzle", "migration"],
      postgresql_specialist: ["postgresql", "postgres", "sql", "query", "index", "rls"],
      devops_specialist: ["devops", "kubernetes", "docker", "terraform", "deploy", "infrastructure"],
      ml_ai_specialist: ["ml", "ai", "machine learning", "model", "training", "llm", "embeddings"],
      mobile_specialist: ["mobile", "ios", "android", "react native", "flutter"],
      security_principles: ["security", "auth", "vulnerability", "owasp", "threat", "xss", "csrf"],
      auth_patterns: ["authentication", "oauth", "jwt", "session", "login", "sso"],
      testing_patterns: ["test", "testing", "tdd", "unit test", "e2e", "coverage"],
      cicd_patterns: ["ci", "cd", "pipeline", "github actions", "deploy", "workflow"],
      systems_thinking: ["tradeoff", "trade-off", "complexity", "emergent", "feedback loop"],
      // v2.2.0 — three new skills
      hallucination_guard: ["hallucination", "fabricat", "wrong", "incorrect", "confiden", "fact check", "verify", "inaccurate", "made up", "false", "grounding"],
      "agentic-orchestrator": ["agent", "agentic", "multi-agent", "workflow automation", "orchestrat", "tool use", "react loop", "memory system", "human in the loop", "hitl", "subagent"],
      industry_knowledge_anchor: ["healthcare", "medical", "legal", "compliance", "finance", "fintech", "agriculture", "education", "manufacturing", "logistics", "retail", "energy", "industry", "regulation", "vertical"],
    };

    const taskLower = task.toLowerCase();

    // Score each skill against the task keywords
    const scored = allSkills
      .filter(s => prefer_tier === undefined || s.metadata.tier >= prefer_tier)
      .map(skill => {
        const signals = DOMAIN_SIGNALS[skill.metadata.skill_name] ?? [];
        const score = signals.reduce((acc, kw) => acc + (taskLower.includes(kw) ? 1 : 0), 0);
        return { skill, score };
      })
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || a.skill.metadata.tier - b.skill.metadata.tier);

    const recommended: ParsedSkill[] = [];
    const addSkill = (skillName: string) => {
      const skill = registry.get(skillName);
      if (skill && !skill.is_archived && !recommended.some(item => item.metadata.skill_name === skillName)) {
        recommended.push(skill);
      }
    };

    const isHighStakes = ["medical", "healthcare", "legal", "law", "finance", "financial", "fintech", "regulation", "compliance"]
      .some(signal => taskLower.includes(signal));
    const isIndustryRequest = ["industry", "vertical", "healthcare", "medical", "legal", "finance", "fintech", "agriculture", "education", "manufacturing", "logistics", "retail", "energy"]
      .some(signal => taskLower.includes(signal));
    const isAgenticRequest = ["agentic", "multi-agent", "workflow automation", "orchestrat", "human in the loop", "hitl", "subagent"]
      .some(signal => taskLower.includes(signal));

    // Accuracy controls run before domain work where ungrounded output could
    // cause material harm.
    if (isHighStakes || isIndustryRequest) addSkill("hallucination_guard");
    if (isIndustryRequest) addSkill("industry_knowledge_anchor");

    // Include architecture for a substantial system request.
    const architectSkill = registry.get("software_architect");
    if (architectSkill && !taskLower.includes("fix") && !taskLower.includes("bug") && recommended.length < max_steps) {
      addSkill("software_architect");
    }

    // Add top-scored skills (avoid duplicates)
    for (const { skill } of scored) {
      if (recommended.length >= max_steps) break;
      if (recommended.find(s => s.metadata.skill_name === skill.metadata.skill_name)) continue;
      recommended.push(skill);
    }

    // Let the orchestrator assemble the grounded steps into a supervised plan.
    if (isAgenticRequest && recommended.length < max_steps) addSkill("agentic-orchestrator");

    // Ensure at least 2 skills
    if (recommended.length < 2) {
      const fallback = allSkills.find(s =>
        s.metadata.tier === 1 && !recommended.find(r => r.metadata.skill_name === s.metadata.skill_name)
      );
      if (fallback) recommended.push(fallback);
    }

    if (recommended.length === 0) {
      return {
        content: [{ type: "text", text: "No relevant skills found for this task. Try `list_skills` to browse all available skills." }],
      };
    }

    const workflowNames = recommended.map(s => s.metadata.skill_name);

    const output = [
      `# Recommended Workflow for Your Task`,
      ``,
      `**Task:** ${task}`,
      ``,
      `## Recommended Skill Sequence`,
      ``,
      `\`${workflowNames.join("\` → \`")}\``,
      ``,
      `## Step-by-Step Rationale`,
      ``,
      ...recommended.map((skill, i) => [
        `### Step ${i + 1}: ${skill.metadata.display_name}`,
        `- **Why:** ${DOMAIN_SIGNALS[skill.metadata.skill_name]?.slice(0, 3).join(", ") ?? "General"} expertise needed for this task`,
        `- **Tier:** ${skill.metadata.tier} | **Temperature:** ${skill.metadata.temperature_mode}`,
        `- **SDS Compliant:** ${validateSDS(skill).valid ? "✅ Yes" : "⚠️ Partial"}`,
        ``,
      ].join("\n")),
      `## How to Execute`,
      ``,
      `Run this workflow with:`,
      `\`\`\``,
      `chain_skills({`,
      `  workflow: ${JSON.stringify(workflowNames)},`,
      `  initial_context: "${task.slice(0, 100)}${task.length > 100 ? "..." : ""}"`,
      `})`,
      `\`\`\``,
      ``,
      `Or activate each skill individually for more control:`,
      ...workflowNames.map(n => `- \`activate_skill({ skill_name: "${n}" })\``),
    ].join("\n");

    return { content: [{ type: "text", text: output }] };
  }
);

// ─── Tool 6: get_skill_routing ────────────────────────────────────────────────

server.tool(
  "get_skill_routing",
  "Route a user request to the single best-matching skill. Returns the recommended skill with confidence score and explanation. Use this when you want one skill, not a full workflow.",
  {
    request: z.string().describe(
      "The user's request or question. The router will match it to the best skill."
    ),
    domain_hint: z.string().optional().describe(
      "Optional domain keyword to narrow the search (e.g. 'security', 'frontend', 'database')."
    ),
  },
  { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false, title: "Get Skill Routing" },
  async ({ request, domain_hint }) => {
    const allSkills = [...registry.entries()]
      .filter(([key, skill]) => !key.includes("@") && !skill.is_archived)
      .map(([, skill]) => skill);

    const ROUTING_SIGNALS: Record<string, string[]> = {
      // ─── Tier 0: System Primaries ─────────────────────────────────────────
      software_architect:          ["architect", "system design", "scale", "trade-off", "microservice", "monolith", "distributed", "design pattern", "event-driven", "cqrs", "ddd"],
      agentic_orchestrator:        ["agent", "agentic", "multi-agent", "orchestrat", "tool use", "human in the loop", "hitl", "subagent", "autonomous", "llm workflow"],
      alignment_guardian:          ["alignment", "drift", "misalignment", "intent diverge", "scope creep", "specification drift", "clarify intent", "confusion loop"],
      hallucination_guard:         ["hallucination", "fabricat", "wrong", "incorrect", "fact check", "verify", "inaccurate", "made up", "false", "grounding", "citation"],
      judgment_engine:             ["judgment", "decision", "ethics", "moral", "prioritise", "dilemma", "ambiguous decision", "risk judgment", "evaluate option"],
      codebase_audit_before_build: ["audit", "before build", "codebase audit", "pre-build", "readiness check", "BLOCKED", "PARTIAL", "mock detection"],

      // ─── Tier 1: Domain Specialists ───────────────────────────────────────
      backend_specialist:          ["api", "backend", "rest", "graphql", "server", "endpoint", "service layer", "grpc", "websocket", "microservice"],
      frontend_specialist:         ["frontend", "css", "html", "responsive", "ui", "layout", "accessibility", "web design", "component", "animation"],
      mobile_specialist:           ["ios", "android", "mobile", "react native", "flutter", "app store", "push notification", "offline", "swift", "kotlin"],
      devops_specialist:           ["kubernetes", "k8s", "docker", "terraform", "helm", "ci/cd", "infra", "deploy", "cloud", "aws", "gcp", "azure"],
      ml_ai_specialist:            ["machine learning", "neural", "model train", "llm", "embedding", "vector", "ai", "deep learning", "nlp", "computer vision"],
      database_specialist:         ["database", "schema design", "orm", "entity", "relation", "prisma", "neon", "supabase", "migration"],
      cybersecurity_specialist:    ["security", "vulnerability", "owasp", "xss", "sql injection", "threat model", "pentest", "zero trust", "soc 2", "encryption"],
      finance_specialist:          ["finance", "financial model", "valuation", "dcf", "npv", "irr", "balance sheet", "p&l", "budget", "forecast", "capex"],
      healthcare_specialist:       ["healthcare", "clinical", "medical", "patient", "ehr", "hipaa", "gdpr health", "diagnosis", "pharma", "health data"],
      fintech_specialist:          ["fintech", "payment", "mpesa", "mobile money", "kyc", "aml", "cbdc", "open banking", "psd2", "swift", "remittance"],
      legal_specialist:            ["legal", "contract", "law", "gdpr", "compliance", "regulation", "jurisdiction", "clause", "dispute", "intellectual property"],
      industry_knowledge_anchor:   ["industry", "vertical", "cross-sector", "domain knowledge", "market landscape", "sector analysis"],
      industry_analyst:            ["analyst", "market analysis", "competitive intelligence", "landscape", "industry report", "benchmark"],
      agriculture_specialist:      ["agriculture", "farming", "crop", "soil", "pesticide", "fertiliser", "harvest", "irrigation", "smallholder", "food system"],
      education_specialist:        ["education", "learning", "pedagogy", "curriculum", "student", "edtech", "classroom", "bloom", "assessment", "e-learning"],
      manufacturing_specialist:    ["manufacturing", "lean", "six sigma", "oee", "production", "quality control", "iso 9001", "assembly line", "industry 4.0", "tpm"],
      logistics_specialist:        ["logistics", "supply chain", "freight", "shipping", "incoterms", "customs", "warehouse", "last mile", "inventory", "fulfilment"],
      energy_specialist:           ["energy", "solar", "renewable", "power system", "battery", "bess", "microgrid", "load shedding", "photovoltaic", "utility"],
      real_estate_specialist:      ["real estate", "property", "land title", "conveyancing", "lease", "zoning", "valuation", "mortgage", "tenure", "freehold"],
      government_specialist:       ["government", "public sector", "procurement", "policy", "regulation", "freedom of information", "digital public", "civil service"],
      media_specialist:            ["media", "copyright", "ip", "licensing", "content rights", "music sync", "fair use", "berne convention", "publishing", "broadcast"],
      retail_specialist:           ["retail", "ecommerce", "merchandising", "inventory turn", "gmroi", "consumer protection", "pci-dss", "checkout", "omnichannel"],
      hospitality_specialist:      ["hospitality", "hotel", "restaurant", "tourism ops", "food service", "revenue management", "front office", "housekeeping", "pms"],
      tourism_specialist:          ["tourism", "travel", "destination", "safari", "ecotourism", "trip planning", "booking", "tour operator", "visa", "itinerary"],
      data_science_specialist:     ["data science", "statistics", "causal inference", "a/b test", "experiment", "dbt", "analytics", "bi", "dashboard", "pandas"],
      financial_due_diligence:     ["due diligence", "diligence", "acquisition", "m&a", "deal", "audit trail", "financial review", "target company"],
      agentic_workflow_specialist:  ["agentic workflow", "autonomous workflow", "workflow design", "agent pipeline", "tool chain", "langgraph", "dify", "n8n"],
      model_intelligence:          ["model intelligence", "model selection", "model comparison", "llm benchmark", "prompt engineering", "context window", "token"],

      // ─── Tier 2: Tool & Language Specialists ──────────────────────────────
      react_expert:                ["react", "hooks", "useState", "useEffect", "context", "redux", "zustand", "suspense", "server component"],
      nextjs_expert:               ["next.js", "nextjs", "app router", "rsc", "next config", "vercel", "edge runtime", "middleware"],
      typescript_specialist:       ["typescript", "type error", "generic", "interface", "type guard", "ts config", "discriminated union", "infer"],
      nodejs_expert:               ["node", "nodejs", "event loop", "stream", "buffer", "npm", "esm", "commonjs", "worker thread"],
      python_specialist:           ["python", "django", "flask", "fastapi", "pip", "virtual env", "pytest", "pandas", "asyncio"],
      postgresql_specialist:       ["postgres", "postgresql", "slow query", "index", "vacuum", "rls", "explain", "pg", "pgvector", "connection pool"],
      docker_specialist:           ["docker", "dockerfile", "container", "image layer", "compose", "registry", "rootless", "multi-stage build"],
      auth_patterns:               ["authentication", "login", "oauth", "jwt", "session", "password", "mfa", "sso", "oidc", "pkce"],

      // ─── Tier 3: Design, Quality, Patterns ────────────────────────────────
      design_token_architecture:   ["design token", "token system", "theming", "style dictionary", "css variable", "design system", "semantic token"],
      accessible_interaction_patterns: ["accessibility", "wcag", "aria", "screen reader", "keyboard nav", "focus management", "a11y"],
      motion_and_reduced_motion:   ["animation", "motion", "reduced motion", "prefers-reduced-motion", "transition", "css animation", "vestibular"],
      responsive_composition_patterns: ["responsive", "grid", "flexbox", "container query", "fluid type", "intrinsic sizing", "breakpoint", "rtl"],
      visual_system_governance:    ["design governance", "change management", "visual regression", "rollback design", "design ops", "component library"],
      testing_patterns:            ["test", "unit test", "integration test", "e2e", "coverage", "tdd", "mock", "snapshot", "playwright", "vitest"],
      cicd_patterns:               ["ci", "pipeline", "github actions", "deployment", "rollback", "canary", "blue-green", "release"],
      security_principles:         ["security principle", "threat", "vulnerability", "xss", "csrf", "injection", "owasp top 10"],
      systems_thinking:            ["complexity", "trade-off", "emergent", "first principles", "mental model", "feedback loop", "causal loop"],
      prompt_quality_evaluator:    ["prompt quality", "prompt eval", "rubric", "prompt score", "prompt audit", "sds compliance", "prompt injection"],
      industry_intelligence:       ["industry intelligence", "pestle", "porter", "competitive", "horizon scanning", "market intelligence", "african market"],

      // ─── Tier 4: Meta-Governance & Judgment ───────────────────────────────
      fact_checker:                ["fact check", "claim verify", "source", "citation needed", "misinformation", "evidence", "primary source"],
    };


    const reqLower = (domain_hint ? `${request} ${domain_hint}` : request).toLowerCase();

    const scored = allSkills
      .map(skill => {
        const signals = ROUTING_SIGNALS[skill.metadata.skill_name] ?? [];
        const matchedSignals = signals.filter(kw => reqLower.includes(kw));
        const score = matchedSignals.length * 2
          + (reqLower.includes(skill.metadata.domain.toLowerCase()) ? 3 : 0);
        const maxScore = signals.length * 2 + 3;
        return { skill, score, matchedSignals, maxScore };
      })
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score);

    if (scored.length === 0) {
      // Suggest the closest skill by name substring as a soft hint
      const nameFallback = allSkills.find(s =>
        reqLower.includes(s.metadata.domain.toLowerCase()) ||
        reqLower.split(/\s+/).some(w => w.length > 3 && s.metadata.skill_name.includes(w))
      );
      return {
        content: [{
          type: "text",
          text: [
            `No clear skill match for: "${request}"`,
            ``,
            ...(nameFallback ? [
              `**Possible match:** \`${nameFallback.metadata.skill_name}\` — try \`get_skill_routing\` with a more specific request.`,
              ``,
            ] : []),
            `Use \`list_skills\` to browse all 54 available skills, or \`create_workflow\` to get a multi-skill recommendation.`,
          ].join("\n"),
        }],
      };
    }

    const best = scored[0];
    const confidence = Math.min(100, Math.round((best.score / best.maxScore) * 100));
    const alternatives = scored.slice(1, 4).map(({ skill, matchedSignals }) =>
      `- \`${skill.metadata.skill_name}\` (${skill.metadata.display_name}) — matched: ${matchedSignals.slice(0, 3).join(", ")}`
    );

    const output = [
      `# Skill Routing Result`,
      ``,
      `**Request:** ${request}`,
      ``,
      `## Best Match`,
      ``,
      `**\`${best.skill.metadata.skill_name}\`** — ${best.skill.metadata.display_name}`,
      `- **Confidence:** ${confidence}%`,
      `- **Tier:** ${best.skill.metadata.tier} | **Domain:** ${best.skill.metadata.domain}`,
      `- **Temperature:** ${best.skill.metadata.temperature_mode}`,
      `- **Matched signals:** ${best.matchedSignals.length > 0 ? best.matchedSignals.join(", ") : "domain match"}`,
      ``,
      `**To activate:**`,
      `\`\`\``,
      `activate_skill({ skill_name: "${best.skill.metadata.skill_name}" })`,
      `\`\`\``,
      ``,
      ...(alternatives.length > 0 ? [
        `## Alternative Matches`,
        ``,
        ...alternatives,
        ``,
      ] : []),
      `---`,
      `For a full multi-skill plan, use \`create_workflow\` with the same request.`,
    ].join("\n");


    return { content: [{ type: "text", text: output }] };
  }
);

// ─── Tool 7: list_connectors ──────────────────────────────────────────────────

const AVAILABLE_CONNECTORS = [
  { slug: "github", name: "GitHub", category: "Developer Tools", authType: "api_key", description: "Repository management, issues, PRs, and GitHub Actions." },
  { slug: "postgresql", name: "PostgreSQL", category: "Data", authType: "connection_string", description: "Relational database operations, schema inspection, and SQL queries." },
  { slug: "supabase", name: "Supabase", category: "Data", authType: "connection_string", description: "Postgres database, auth, and backend integrations." },
  { slug: "neon", name: "Neon Serverless Postgres", category: "Data", authType: "connection_string", description: "Serverless Postgres with branching and compute autoscaling." },
  { slug: "slack", name: "Slack", category: "Communication", authType: "api_key", description: "Workspace notifications, channels, and agent interactions." },
  { slug: "stripe", name: "Stripe", category: "Finance", authType: "api_key", description: "Payments, subscriptions, customer billing, and webhooks." },
  { slug: "mpesa", name: "M-Pesa (Daraja)", category: "Finance", authType: "api_key", description: "African mobile money STK push, payments, and settlements." },
  { slug: "resend", name: "Resend", category: "Communication", authType: "api_key", description: "Transactional email delivery and notification services." },
  { slug: "google-drive", name: "Google Drive", category: "Productivity", authType: "oauth2", description: "Cloud documents, spreadsheets, and file storage." },
  { slug: "notion", name: "Notion", category: "Productivity", authType: "api_key", description: "Structured knowledge base, notes, and database sync." },
];

server.tool(
  "list_connectors",
  "List all available and configured external tool connectors in SkillOS Labs Inc (GitHub, PostgreSQL, Slack, Stripe, M-Pesa, etc.). Shows integration status and capabilities.",
  {
    category: z.string().optional().describe("Filter by category: 'Developer Tools', 'Data', 'Communication', 'Finance', 'Productivity'"),
  },
  { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false, title: "List Connectors" },
  async ({ category }) => {
    const filtered = category
      ? AVAILABLE_CONNECTORS.filter(c => c.category.toLowerCase().includes(category.toLowerCase()))
      : AVAILABLE_CONNECTORS;

    const output = [
      `# SkillOS Labs Inc Tool Connectors (${filtered.length} available)`,
      ``,
      `External tools and services connected to SkillOS Labs Inc:`,
      ``,
      ...filtered.map(c => {
        const envKey = c.slug === "github" ? "GITHUB_TOKEN" : c.slug === "postgresql" ? "DATABASE_URL" : c.slug === "slack" ? "SLACK_BOT_TOKEN" : "";
        const envPresent = envKey && Boolean(process.env[envKey]);
        const statusIcon = envPresent ? "🟢 Connected (Local Env)" : "⚪ Available to Connect";
        return [
          `### ${c.name} (\`${c.slug}\`)`,
          `- **Category:** ${c.category} | **Auth:** ${c.authType}`,
          `- **Status:** ${statusIcon}`,
          `- **Description:** ${c.description}`,
          ``,
        ].join("\n");
      }),
      `---`,
      `To test a connector's connectivity: use \`test_connector({ slug: "github" })\`.`,
    ].join("\n");

    return { content: [{ type: "text", text: output }] };
  }
);

// ─── Tool 8: test_connector ──────────────────────────────────────────────────

server.tool(
  "test_connector",
  "Test connectivity to a SkillOS Labs Inc tool connector (e.g. 'github', 'slack', 'postgresql'). Verifies credentials and reports connection health.",
  {
    slug: z.string().describe("The connector slug to test (e.g., 'github', 'slack', 'postgresql')"),
  },
  { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true, title: "Test Connector" },
  async ({ slug }) => {
    const connector = AVAILABLE_CONNECTORS.find(c => c.slug === slug);
    if (!connector) {
      return {
        content: [{
          type: "text",
          text: `❌ Connector '${slug}' not recognized. Use \`list_connectors\` to view available connectors.`,
        }],
        isError: true,
      };
    }

    const startTime = Date.now();
    let statusMessage = "";
    let isOk = false;

    if (slug === "github") {
      const token = process.env.GITHUB_TOKEN || process.env.GITHUB_PERSONAL_ACCESS_TOKEN;
      if (!token) {
        statusMessage = "⚠️ GITHUB_TOKEN environment variable is not set. Connector is ready once token is configured.";
      } else {
        try {
          const res = await fetch("https://api.github.com/user", {
            headers: { Authorization: `Bearer ${token}`, "User-Agent": "SkillOS Labs Inc/4.0" },
            signal: AbortSignal.timeout(4000),
          });
          if (res.ok) {
            const data = (await res.json()) as { login?: string; plan?: { name?: string } };
            isOk = true;
            statusMessage = `✅ Connected to GitHub API as @${data.login || "user"} (${Date.now() - startTime}ms).`;
          } else {
            statusMessage = `❌ GitHub API returned HTTP ${res.status}. Check token validity or scope.`;
          }
        } catch (err) {
          statusMessage = `❌ GitHub connection failed: ${err instanceof Error ? err.message : err}`;
        }
      }
    } else if (slug === "mpesa") {
      const consumerKey = process.env.MPESA_CONSUMER_KEY;
      const consumerSecret = process.env.MPESA_CONSUMER_SECRET;
      if (!consumerKey || !consumerSecret) {
        statusMessage = "⚠️ MPESA_CONSUMER_KEY and MPESA_CONSUMER_SECRET are not set. Add Safaricom Daraja credentials to enable this connector.";
      } else {
        try {
          // Obtain OAuth token from Safaricom sandbox to verify credentials
          const creds = Buffer.from(`${consumerKey}:${consumerSecret}`).toString("base64");
          const res = await fetch(
            "https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials",
            {
              headers: { Authorization: `Basic ${creds}` },
              signal: AbortSignal.timeout(6000),
            }
          );
          if (res.ok) {
            isOk = true;
            statusMessage = `✅ M-Pesa Daraja sandbox authenticated successfully (${Date.now() - startTime}ms). Credentials are valid.`;
          } else {
            statusMessage = `❌ M-Pesa Daraja returned HTTP ${res.status}. Check consumer key/secret.`;
          }
        } catch (err) {
          statusMessage = `❌ M-Pesa connection failed: ${err instanceof Error ? err.message : err}`;
        }
      }
    } else if (slug === "postgresql" || slug === "supabase" || slug === "neon") {
      const dbUrl = process.env.DATABASE_URL;
      if (!dbUrl) {
        statusMessage = "⚠️ DATABASE_URL is not set locally.";
      } else {
        isOk = true;
        statusMessage = `✅ Database connection string detected. Protocol: ${dbUrl.split("://")[0]} (${Date.now() - startTime}ms).`;
      }
    } else if (slug === "slack") {
      const token = process.env.SLACK_BOT_TOKEN;
      if (!token) {
        statusMessage = "⚠️ SLACK_BOT_TOKEN is not set. Add a Slack bot token to enable this connector.";
      } else {
        isOk = true;
        statusMessage = `✅ SLACK_BOT_TOKEN detected (${Date.now() - startTime}ms). Connector is ready.`;
      }
    } else if (slug === "resend") {
      const key = process.env.RESEND_API_KEY;
      if (!key) {
        statusMessage = "⚠️ RESEND_API_KEY is not set. Add a Resend API key to enable email delivery.";
      } else {
        isOk = true;
        statusMessage = `✅ RESEND_API_KEY detected (${Date.now() - startTime}ms). Note: a verified sending domain is required for production emails.`;
      }
    } else {
      // Connector has no local env-key handler — credentials are not configured
      // in this environment. Report "Needs Configuration" so callers get an
      // accurate three-state result (Healthy / Needs Configuration / Error).
      statusMessage = `⚠️ ${connector.name} credentials are not configured locally. Set the required environment variables or configure via the SkillOS Labs Inc platform to enable this connector.`;
      isOk = false;
    }

    return {
      content: [{
        type: "text",
        text: [
          `# Connector Health Check: ${connector.name}`,
          `- **Slug:** \`${connector.slug}\``,
          `- **Category:** ${connector.category}`,
          `- **Status:** ${isOk ? "Healthy" : "Needs Configuration"}`,
          `- **Result:** ${statusMessage}`,
        ].join("\n"),
      }],
      isError: !isOk && statusMessage.startsWith("❌"),
    };
  }
);

// ─── Agent Passport Tools ──────────────────────────────────────────────────
registerPassportTools(server);

// ─── Stdio Entry Point ─────────────────────────────────────────────────────────
// Local dev / CLI transport. In production, http-server.ts uses SSE instead.
// The import guard prevents auto-execution when this module is imported by http-server.ts.

async function main(): Promise<void> {
  await initRegistry(REGISTRY_ROOT);

  process.stderr.write(
    `[SkillOS Labs Inc Runtime v${RUNTIME_VERSION}] Starting stdio transport\n` +
    `  Tools: list_skills, activate_skill, get_skill_info, chain_skills, create_workflow, get_skill_routing, list_connectors, test_connector, passport_inspect, passport_verify, passport_threshold_status\n`
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);

  process.stderr.write(`[SkillOS Labs Inc Runtime v${RUNTIME_VERSION}] Connected via stdio — ready\n`);
}

// Only run when this file is the direct entry point, not when imported by http-server.ts
if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) {
  main().catch((err) => {
    process.stderr.write(`[SkillOS Labs Inc Runtime v${RUNTIME_VERSION}] Fatal error: ${err.message}\n`);
    process.exit(1);
  });
}
