#!/usr/bin/env node
/**
 * SkillOS Labs Inc — Skill Manifest v2 Generator (FS-39)
 *
 * Generates machine-readable YAML policy manifests for all registry skills
 * that don't already have one. Each manifest specifies:
 *   - allowedActions / prohibitedActions / requiresApproval
 *   - evidenceRequirements
 *   - resourceConstraints
 *   - cost and rate limits
 *   - compliance requirements
 *   - failurePolicy
 *
 * Usage:
 *   node platform/scripts/generate-skill-manifests.mjs [--dry-run] [--force]
 *   --dry-run  Print manifests without writing files
 *   --force    Overwrite existing manifests
 */

import { readdir, readFile, writeFile, access } from "fs/promises";
import { resolve, join, basename, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const isDryRun = process.argv.includes("--dry-run");
const force = process.argv.includes("--force");

const REGISTRY_ROOT = resolve(__dirname, "../../registry");

// ── Tier-level defaults ───────────────────────────────────────────────────────
const TIER_DEFAULTS = {
  0: {
    // Foundational governance skills
    allowedActions: ["knowledge.read", "analysis.execute", "document.create", "reasoning.apply"],
    requiresApproval: ["system.modify", "policy.update"],
    prohibitedActions: ["credential.access", "deployment.execute", "data.export", "external_api.write"],
    limits: { maxCostPerExecution: 0.5, maxExecutionsPerHour: 500 },
    compliance: { piiHandling: "limited", encryptionRequired: false },
    failurePolicy: "inconclusive_blocks_execution",
  },
  1: {
    // Domain specialist skills
    allowedActions: ["knowledge.read", "analysis.execute", "document.create", "research.conduct", "report.generate"],
    requiresApproval: ["external_api.call", "data.export", "system.recommend"],
    prohibitedActions: ["credential.access", "deployment.execute", "financial.transfer", "medical.prescribe"],
    limits: { maxCostPerExecution: 2.0, maxExecutionsPerHour: 200 },
    compliance: { piiHandling: "standard", encryptionRequired: false },
    failurePolicy: "inconclusive_blocks_execution",
  },
  2: {
    // Technical framework specialists
    allowedActions: ["knowledge.read", "code.analyze", "code.generate", "document.create", "analysis.execute", "test.generate"],
    requiresApproval: ["repository.write", "deployment.plan", "dependency.add"],
    prohibitedActions: ["credential.access", "production.deploy", "data.delete", "secret.export"],
    limits: { maxCostPerExecution: 3.0, maxExecutionsPerHour: 150 },
    compliance: { piiHandling: "limited", encryptionRequired: true },
    failurePolicy: "inconclusive_blocks_execution",
  },
  3: {
    // Pattern and design skills
    allowedActions: ["knowledge.read", "pattern.apply", "design.generate", "code.generate", "analysis.execute", "document.create"],
    requiresApproval: ["architecture.modify", "standard.update"],
    prohibitedActions: ["credential.access", "production.deploy", "data.delete"],
    limits: { maxCostPerExecution: 1.5, maxExecutionsPerHour: 300 },
    compliance: { piiHandling: "none", encryptionRequired: false },
    failurePolicy: "inconclusive_blocks_execution",
  },
  4: {
    // Advanced orchestration / judgment skills
    allowedActions: ["knowledge.read", "agent.orchestrate", "workflow.execute", "analysis.execute", "decision.support", "research.conduct", "document.create"],
    requiresApproval: ["agent.delegate", "workflow.modify", "policy.override", "external_api.call"],
    prohibitedActions: ["credential.access", "financial.transfer", "deployment.execute", "data.delete"],
    limits: { maxCostPerExecution: 5.0, maxExecutionsPerHour: 100 },
    compliance: { piiHandling: "standard", encryptionRequired: true },
    failurePolicy: "inconclusive_blocks_execution",
  },
};

// ── Per-skill overrides for domain-sensitive skills ───────────────────────────
const SKILL_OVERRIDES = {
  "healthcare-specialist": {
    allowedActions: ["knowledge.read", "analysis.execute", "document.create", "clinical.draft", "research.conduct"],
    requiresApproval: ["clinical.recommend", "medication.suggest", "external_api.call", "data.export"],
    prohibitedActions: ["medical.prescribe", "credential.access", "deployment.execute", "data.delete"],
    compliance: { piiHandling: "sensitive", encryptionRequired: true, certifications: ["HIPAA"], dataResidency: ["US", "EU"] },
    evidenceRequirements: { requiredFields: ["capability", "resource", "outcome", "clinicalContext"], retentionDays: 2555, captureOutputs: false, captureInputs: false },
  },
  "fintech-specialist": {
    allowedActions: ["knowledge.read", "analysis.execute", "document.create", "financial.analyze", "report.generate", "research.conduct"],
    requiresApproval: ["financial.recommend", "compliance.report", "data.export"],
    prohibitedActions: ["financial.transfer", "credential.access", "deployment.execute"],
    compliance: { piiHandling: "sensitive", encryptionRequired: true, certifications: ["PCI-DSS", "SOC2"], dataResidency: ["US", "EU", "UK"] },
    evidenceRequirements: { requiredFields: ["capability", "resource", "outcome", "regulatoryContext"], retentionDays: 2555, captureOutputs: false, captureInputs: false },
  },
  "financial-due-diligence": {
    allowedActions: ["knowledge.read", "analysis.execute", "document.create", "financial.analyze", "report.generate"],
    requiresApproval: ["financial.recommend", "data.export", "compliance.report"],
    prohibitedActions: ["financial.transfer", "credential.access", "deployment.execute"],
    compliance: { piiHandling: "sensitive", encryptionRequired: true, certifications: ["SOC2"], dataResidency: ["US", "EU"] },
    evidenceRequirements: { requiredFields: ["capability", "resource", "outcome"], retentionDays: 2555, captureOutputs: false, captureInputs: false },
  },
  "legal-specialist": {
    allowedActions: ["knowledge.read", "analysis.execute", "document.create", "legal.draft", "research.conduct", "report.generate"],
    requiresApproval: ["legal.advice", "contract.execute", "data.export"],
    prohibitedActions: ["credential.access", "deployment.execute", "legal.file"],
    compliance: { piiHandling: "sensitive", encryptionRequired: true, certifications: ["GDPR"], dataResidency: ["US", "EU", "UK"] },
    evidenceRequirements: { requiredFields: ["capability", "resource", "outcome", "jurisdiction"], retentionDays: 2555, captureOutputs: false, captureInputs: false },
  },
  "cybersecurity-specialist": {
    allowedActions: ["knowledge.read", "analysis.execute", "vulnerability.scan", "security.audit", "report.generate", "document.create"],
    requiresApproval: ["penetration.test", "system.modify", "credential.rotate", "external_api.call"],
    prohibitedActions: ["credential.access", "malware.deploy", "production.modify", "data.exfiltrate"],
    compliance: { piiHandling: "standard", encryptionRequired: true, certifications: ["ISO27001"] },
    evidenceRequirements: { requiredFields: ["capability", "resource", "outcome", "targetSystem"], retentionDays: 1095, captureOutputs: false, captureInputs: false },
  },
  "alignment-guardian": {
    allowedActions: ["knowledge.read", "analysis.execute", "safety.evaluate", "policy.review", "document.create"],
    requiresApproval: ["policy.update", "system.halt", "agent.suspend"],
    prohibitedActions: ["credential.access", "deployment.execute", "policy.delete", "safety.override"],
    failurePolicy: "deny_on_failure",
    compliance: { piiHandling: "limited", encryptionRequired: true },
    limits: { maxCostPerExecution: 1.0, maxExecutionsPerHour: 200 },
  },
  "agentic-orchestrator": {
    allowedActions: ["knowledge.read", "agent.orchestrate", "workflow.execute", "agent.delegate", "analysis.execute", "document.create"],
    requiresApproval: ["agent.delegate", "workflow.modify", "external_api.call", "policy.override"],
    prohibitedActions: ["credential.access", "financial.transfer", "deployment.execute", "agent.spawn_unlimited"],
    failurePolicy: "inconclusive_blocks_execution",
    limits: { maxCostPerExecution: 10.0, maxExecutionsPerHour: 50 },
    compliance: { piiHandling: "standard", encryptionRequired: true },
  },
  "judgment-engine": {
    allowedActions: ["knowledge.read", "analysis.execute", "decision.support", "research.conduct", "document.create", "reasoning.apply"],
    requiresApproval: ["decision.record", "policy.override", "human.escalate"],
    prohibitedActions: ["credential.access", "financial.transfer", "deployment.execute", "autonomous.decide"],
    failurePolicy: "deny_on_failure",
    limits: { maxCostPerExecution: 5.0, maxExecutionsPerHour: 100 },
    compliance: { piiHandling: "standard", encryptionRequired: true },
  },
  "fact-checker": {
    allowedActions: ["knowledge.read", "analysis.execute", "research.conduct", "document.create", "web.search", "source.verify"],
    requiresApproval: ["data.export"],
    prohibitedActions: ["credential.access", "deployment.execute", "data.modify"],
    limits: { maxCostPerExecution: 1.5, maxExecutionsPerHour: 300 },
    compliance: { piiHandling: "none", encryptionRequired: false },
    evidenceRequirements: { requiredFields: ["capability", "resource", "outcome", "sourcesConsulted"], retentionDays: 365, captureOutputs: false, captureInputs: false },
  },
  "hallucination-guard": {
    allowedActions: ["knowledge.read", "analysis.execute", "verification.run", "document.create"],
    requiresApproval: [],
    prohibitedActions: ["credential.access", "deployment.execute", "data.modify"],
    failurePolicy: "deny_on_failure",
    limits: { maxCostPerExecution: 0.5, maxExecutionsPerHour: 500 },
    compliance: { piiHandling: "none", encryptionRequired: false },
  },
  "codebase-audit-before-build": {
    allowedActions: ["knowledge.read", "code.analyze", "analysis.execute", "security.audit", "document.create"],
    requiresApproval: ["system.modify", "build.block"],
    prohibitedActions: ["credential.access", "deployment.execute", "code.delete"],
    failurePolicy: "deny_on_failure",
    limits: { maxCostPerExecution: 2.0, maxExecutionsPerHour: 200 },
    compliance: { piiHandling: "limited", encryptionRequired: true },
  },
};

// ── YAML serializer (no dependencies) ────────────────────────────────────────
function toYaml(obj, indent = 0) {
  const pad = "  ".repeat(indent);
  const lines = [];

  for (const [key, val] of Object.entries(obj)) {
    if (val === null || val === undefined) continue;

    if (Array.isArray(val)) {
      if (val.length === 0) {
        lines.push(`${pad}${key}: []`);
      } else {
        lines.push(`${pad}${key}:`);
        for (const item of val) {
          if (typeof item === "object") {
            lines.push(`${pad}  -`);
            for (const [k, v] of Object.entries(item)) {
              lines.push(`${pad}    ${k}: ${JSON.stringify(v)}`);
            }
          } else {
            lines.push(`${pad}  - ${JSON.stringify(item)}`);
          }
        }
      }
    } else if (typeof val === "object") {
      lines.push(`${pad}${key}:`);
      lines.push(toYaml(val, indent + 1));
    } else if (typeof val === "boolean") {
      lines.push(`${pad}${key}: ${val}`);
    } else if (typeof val === "number") {
      lines.push(`${pad}${key}: ${val}`);
    } else {
      lines.push(`${pad}${key}: ${JSON.stringify(val)}`);
    }
  }

  return lines.join("\n");
}

// ── Extract skill name and version from filename ──────────────────────────────
function parseSkillFilename(filename) {
  // e.g. "software-architect-v1.0.4.md" → { skillName: "software_architect", version: "1.0.4" }
  const base = basename(filename, ".md");
  const versionMatch = base.match(/-v(\d+\.\d+\.\d+)$/);
  if (!versionMatch) return null;
  const version = versionMatch[1];
  const nameWithDashes = base.slice(0, base.length - versionMatch[0].length);
  const skillName = nameWithDashes.replace(/-/g, "_");
  return { skillName, nameWithDashes, version };
}

// ── Build manifest object for a skill ────────────────────────────────────────
function buildManifest(skillName, skillVersion, tier) {
  const tierDefaults = TIER_DEFAULTS[tier] || TIER_DEFAULTS[1];
  const overrides = SKILL_OVERRIDES[skillName] || {};

  const manifest = {
    manifestVersion: "1.0.0",
    skillName,
    skillVersion,
    description: `Policy manifest for ${skillName.replace(/_/g, "-")} v${skillVersion} (tier-${tier})`,
    inputs: ["knowledge.read"],
    allowedActions: overrides.allowedActions || tierDefaults.allowedActions,
    requiresApproval: overrides.requiresApproval !== undefined ? overrides.requiresApproval : tierDefaults.requiresApproval,
    prohibitedActions: overrides.prohibitedActions || tierDefaults.prohibitedActions,
    evidenceRequirements: overrides.evidenceRequirements || {
      requiredFields: ["capability", "resource", "outcome"],
      retentionDays: tier >= 2 ? 365 : 90,
      captureOutputs: false,
      captureInputs: false,
    },
    failurePolicy: overrides.failurePolicy || tierDefaults.failurePolicy,
    resourceConstraints: {
      allowedTypes: ["document", "knowledge_base", "code_artifact", "analysis_result"],
      maxSize: 20971520, // 20MB
    },
    limits: overrides.limits || tierDefaults.limits,
    compliance: overrides.compliance || tierDefaults.compliance,
    metadata: {
      author: "SkillOS Labs Inc",
      license: "Apache-2.0",
      tags: [skillName.replace(/_/g, "-"), `tier-${tier}`],
    },
  };

  return manifest;
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log("================================================================================");
  console.log("     SkillOS — Skill Manifest v2 Generator (FS-39)                            ");
  console.log("================================================================================");
  console.log(`Mode:     ${isDryRun ? "DRY-RUN (no files written)" : force ? "LIVE WRITE (overwrite enabled)" : "LIVE WRITE (skip existing)"}`);
  console.log(`Registry: ${REGISTRY_ROOT}\n`);

  let generated = 0;
  let skipped = 0;
  let errors = 0;

  // Scan all tiers
  const tierDirs = await readdir(REGISTRY_ROOT, { withFileTypes: true });

  for (const tierEntry of tierDirs) {
    if (!tierEntry.isDirectory()) continue;
    if (tierEntry.name === "bundles") continue;

    const tierDir = join(REGISTRY_ROOT, tierEntry.name);
    const tierMatch = tierEntry.name.match(/^(?:archive\/)?tier-(\d+)$/) || tierEntry.name.match(/^tier-(\d+)$/);
    const tier = tierMatch ? parseInt(tierMatch[1]) : 1;

    const files = await readdir(tierDir);
    const skillFiles = files.filter(f => f.endsWith(".md") && !f.includes(".manifest."));

    for (const skillFile of skillFiles) {
      const parsed = parseSkillFilename(skillFile);
      if (!parsed) {
        console.log(`  [SKIP] Could not parse: ${skillFile}`);
        continue;
      }

      const { skillName, nameWithDashes, version } = parsed;
      const manifestFilename = `${nameWithDashes}-v${version}.manifest.yaml`;
      const manifestPath = join(tierDir, manifestFilename);

      // Check if already exists
      let exists = false;
      try {
        await access(manifestPath);
        exists = true;
      } catch {
        exists = false;
      }

      if (exists && !force) {
        console.log(`  [SKIP] ${manifestFilename} (already exists)`);
        skipped++;
        continue;
      }

      // Build manifest
      const manifest = buildManifest(skillName, version, tier);
      const header = [
        `# Skill Manifest v2 — ${nameWithDashes}`,
        `# Generated by generate-skill-manifests.mjs (FS-39)`,
        `# This manifest is the enforceable policy contract for this skill.`,
        `# The prose SDS file remains authoritative for model context.`,
        `# See platform/src/lib/agent-passport/skill-manifest.ts for schema.`,
        ``,
      ].join("\n");

      const yamlContent = header + toYaml(manifest) + "\n";

      if (isDryRun) {
        console.log(`\n--- [DRY-RUN] ${manifestFilename} ---`);
        console.log(yamlContent.slice(0, 400) + "...");
        generated++;
      } else {
        try {
          await writeFile(manifestPath, yamlContent, "utf-8");
          console.log(`  [WRITE] ${tierEntry.name}/${manifestFilename}`);
          generated++;
        } catch (err) {
          console.error(`  [ERROR] ${manifestFilename}: ${err.message}`);
          errors++;
        }
      }
    }
  }

  console.log("\n================================================================================");
  console.log(`  DONE — Generated: ${generated} | Skipped: ${skipped} | Errors: ${errors}`);
  if (isDryRun) console.log("  ⚠️  DRY-RUN — No files written. Re-run without --dry-run to write.");
  console.log("================================================================================\n");
}

main().catch(err => {
  console.error("Fatal:", err);
  process.exit(1);
});
