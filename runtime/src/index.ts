/**
 * SkillOS MCP Runtime — Main Entry Point
 *
 * Initializes the McpServer, registers all four tools, connects via stdio.
 * Uses the high-level McpServer API from @modelcontextprotocol/sdk.
 *
 * IMPORTANT: Never use console.log() in an stdio MCP server — it corrupts
 * the JSON-RPC stream. All logging goes to stderr (console.error / process.stderr.write).
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { loadRegistry } from "./skill-loader.js";
import { validateSDS, enforceSDSCompliance } from "./sds-validator.js";
import { ParsedSkill, SkillRegistry, SessionContext } from "./types.js";

// ─── Resolve the registry root (2 levels up from /runtime/src/) ──────────────

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REGISTRY_ROOT = path.resolve(__dirname, "..", "..", "registry");

// ─── Initialize MCP Server ───────────────────────────────────────────────────

const server = new McpServer({
  name: "skillos-runtime",
  version: "3.0.0",
});

// ─── Registry (loaded once on startup) ───────────────────────────────────────

let registry: SkillRegistry = new Map();

// Active sessions for chain_skills
const sessions = new Map<string, SessionContext>();

// ─── Helper: Format skill summary for list output ────────────────────────────

function formatSkillSummary(skill: ParsedSkill): string {
  const validation = validateSDS(skill);
  const sdsStatus = validation.valid ? "✅ SDS-compliant" : `⚠️ Missing: ${validation.missing_components.join(", ")}`;
  const warnings = validation.warnings.length > 0 ? `\n  ⚠ ${validation.warnings.join("\n  ⚠ ")}` : "";

  return [
    `**${skill.metadata.display_name}** (${skill.metadata.skill_name})`,
    `  Version: ${skill.metadata.version} | Tier: ${skill.metadata.tier} | Status: ${skill.metadata.status}`,
    `  Domain: ${skill.metadata.domain}`,
    `  ${sdsStatus}${warnings}`,
    `  Compatible with: ${skill.metadata.compatible_with.join(", ") || "standalone"}`,
  ].join("\n");
}

// ─── Tool 1: list_skills ─────────────────────────────────────────────────────

server.tool(
  "list_skills",
  "List all available SkillOS skills in the registry. Filter by tier (0-4) or domain keyword. Shows SDS compliance status for each skill.",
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
  async ({ tier, domain, include_archived }) => {
    const activeSkills = [...registry.entries()]
      .filter(([key, skill]) => {
        // Filter out archived unless explicitly requested
        if (!include_archived && skill.is_archived) return false;
        if (key.includes("@")) return include_archived; // archive key format
        if (tier !== undefined && skill.metadata.tier !== tier) return false;
        if (domain && !skill.metadata.domain.toLowerCase().includes(domain.toLowerCase())) return false;
        return true;
      })
      .map(([, skill]) => skill);

    if (activeSkills.length === 0) {
      return {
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
      `# SkillOS Registry — ${activeSkills.length} skill(s)${tier !== undefined ? ` (Tier ${tier})` : ""}${domain ? ` matching "${domain}"` : ""}\n`,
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

    return { content: [{ type: "text", text: output.join("\n") }] };
  }
);

// ─── Tool 2: activate_skill ──────────────────────────────────────────────────

server.tool(
  "activate_skill",
  "Activate a SkillOS skill. The model will operate under that skill's full professional identity, decision engine, constraint matrix, failure mode library, and quality gates. SDS compliance is enforced — incomplete skills cannot be activated.",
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
  },
  async ({ skill_name, version, archive, temperature_override }) => {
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
          text: `❌ SDS Validation Failed\n\n${error.message}\n\nThis skill cannot be activated until all 13 SDS components are present. Open a PR to complete the missing components.`,
        }],
        isError: true,
      };
    }

    const validation = validateSDS(skill);
    const effectiveTemperature = temperature_override || skill.metadata.temperature_mode;

    const warnings = validation.warnings.length > 0
      ? `\n\n⚠️ **Warnings:**\n${validation.warnings.map(w => `- ${w}`).join("\n")}`
      : "";

    const activationPrompt = [
      `# SkillOS Skill Activated: ${skill.metadata.display_name} v${skill.metadata.version}`,
      ``,
      `**Temperature Mode:** ${effectiveTemperature}`,
      `**Tier:** ${skill.metadata.tier} | **Domain:** ${skill.metadata.domain}`,
      `**SDS Compliance:** ✅ All 13 components verified`,
      warnings,
      ``,
      `---`,
      ``,
      `The following skill definition is now active. The model operates under this identity, decision engine, constraint matrix, and quality gates for all subsequent responses in this session.`,
      ``,
      `---`,
      ``,
      skill.raw_content,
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
      `- **Status:** ${skill.metadata.status}`,
      `- **Domain:** ${skill.metadata.domain}`,
      `- **Subdomain:** ${skill.metadata.subdomain}`,
      `- **Temperature Mode:** ${skill.metadata.temperature_mode}`,
      `- **Compatible With:** ${skill.metadata.compatible_with.join(", ") || "standalone"}`,
      `- **Dependencies:** ${skill.metadata.dependencies.join(", ") || "none"}`,
      `- **License:** ${skill.metadata.license}`,
      `- **Last Reviewed:** ${skill.metadata.last_reviewed}`,
      ``,
      `## SDS Compliance Report`,
      validation.valid
        ? `✅ **All 13 components present — skill is SDS-compliant**`
        : `❌ **${validation.missing_components.length} missing components — skill cannot be activated**`,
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

// ─── Tool 4: chain_skills ────────────────────────────────────────────────────

server.tool(
  "chain_skills",
  "Execute a multi-skill workflow in sequence. Each skill in the chain receives the output of the previous one as additional context, with constraints (regional_context, compliance requirements) propagating automatically through the chain.",
  {
    workflow: z.array(z.string()).min(2).describe(
      "Ordered list of skill_names to activate in sequence (minimum 2). E.g. ['software_architect', 'backend_specialist', 'database_specialist']"
    ),
    initial_context: z.string().describe(
      "The user's request or project description to feed into the first skill in the chain."
    ),
    temperature_override: z.enum(["conservative", "balanced", "creative"]).optional().describe(
      "Apply the same temperature mode to all skills in the chain."
    ),
  },
  async ({ workflow, initial_context, temperature_override }) => {
    // Validate all skills exist and are SDS-compliant before starting
    const validationErrors: string[] = [];
    const skillsInChain: ParsedSkill[] = [];

    for (const skillName of workflow) {
      const skill = registry.get(skillName);
      if (!skill) {
        validationErrors.push(`Skill '${skillName}' not found in the registry.`);
        continue;
      }
      const validation = validateSDS(skill);
      if (!validation.valid) {
        validationErrors.push(
          `Skill '${skillName}' is not SDS-compliant: missing ${validation.missing_components.join(", ")}.`
        );
        continue;
      }
      skillsInChain.push(skill);
    }

    if (validationErrors.length > 0) {
      return {
        content: [{
          type: "text",
          text: [
            `❌ Workflow validation failed. Fix these issues before running the chain:`,
            ...validationErrors.map(e => `  - ${e}`),
          ].join("\n"),
        }],
        isError: true,
      };
    }

    // Build the chained activation prompt
    const chainOutput: string[] = [
      `# SkillOS Multi-Skill Workflow`,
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
      `## Instructions for This Workflow`,
      ``,
      `Execute each skill in the workflow sequence below. For each step:`,
      `1. Operate fully under that skill's identity, decision engine, and quality gates.`,
      `2. Produce structured output as defined in the skill's Output Templates.`,
      `3. At the end of each step, explicitly surface the **handoff fields** from the skill's Collaboration Contract that the next skill requires.`,
      `4. Carry forward all regional context and compliance requirements identified in any previous step.`,
      ``,
      `---`,
      ``,
    ];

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
    chainOutput.push(`*Workflow generated by SkillOS Runtime v3.0 · MIT License*`);

    return { content: [{ type: "text", text: chainOutput.join("\n") }] };
  }
);

// ─── Start Server ─────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  // Load the registry on startup
  registry = await loadRegistry(REGISTRY_ROOT);

  const skillCount = [...registry.keys()].filter(k => !k.includes("@")).length;
  const archivedCount = [...registry.keys()].filter(k => k.includes("@")).length;

  process.stderr.write(
    `[SkillOS Runtime v3.0] Started\n` +
    `  Active skills:   ${skillCount}\n` +
    `  Archived skills: ${archivedCount}\n` +
    `  Registry root:   ${REGISTRY_ROOT}\n`
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);

  process.stderr.write(`[SkillOS Runtime v3.0] Connected via stdio — ready\n`);
}

main().catch((err) => {
  process.stderr.write(`[SkillOS Runtime v3.0] Fatal error: ${err.message}\n`);
  process.exit(1);
});
