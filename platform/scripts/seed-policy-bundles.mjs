#!/usr/bin/env node
/**
 * SkillOS Labs Inc — Policy Bundle Seed Script (FS-40)
 *
 * Seeds the canonical, versioned PolicyBundle records into PostgreSQL:
 * 1. Code Review & Development Policy (code_development_v1)
 * 2. Creative Generation Policy (creative_generation_v1)
 * 3. Research & Analysis Policy (research_analysis_v1)
 * 4. Cloud Deployment Policy (deployment_infrastructure_v1)
 * 5. Fintech & Compliance Policy (fintech_compliance_v1)
 * 6. Healthcare & Clinical Policy (healthcare_clinical_v1)
 *
 * Each policy bundle defines explicit allowed capabilities, denied capabilities,
 * human approval gates, constraints (rate/spend/geo limits), and an immutable
 * canonical SHA-256 policyHash.
 *
 * Usage:
 *   node platform/scripts/seed-policy-bundles.mjs [--apply]
 */

import { PrismaClient } from "@prisma/client";
import { createHash } from "crypto";

const prisma = new PrismaClient();
const shouldApply = process.argv.includes("--apply");

function computeCanonicalPolicyHash(bundle) {
  // Deterministic normalized JSON for hashing
  const normalized = {
    name: bundle.name,
    version: bundle.version,
    allowedCapabilities: [...bundle.allowedCapabilities].sort(),
    deniedCapabilities: [...bundle.deniedCapabilities].sort(),
    requiresApproval: [...bundle.requiresApproval].sort(),
    constraints: bundle.constraints,
    category: bundle.category,
  };
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

const POLICY_BUNDLES = [
  {
    name: "code_development_v1",
    version: "1.0.0",
    description: "Standard developer agent policy: grants repository reading, code generation, and test execution. Blocks secret exfiltration and production deployments. Requires human approval for repository write and dependency additions.",
    category: "code",
    allowedCapabilities: [
      "repository.read",
      "code.analyze",
      "code.generate",
      "test.execute",
      "document.create",
      "analysis.execute",
    ],
    deniedCapabilities: [
      "secret.export",
      "production.deploy",
      "credential.access",
      "data.delete",
    ],
    requiresApproval: [
      "repository.write",
      "pull_request.merge",
      "dependency.add",
      "environment.modify",
    ],
    constraints: {
      maxSpend: { currency: "USD", amount: "5.00" },
      maxActions: 50,
      rateLimit: { actions: 30, windowSeconds: 60 },
      allowedFileExtensions: [".ts", ".tsx", ".js", ".jsx", ".json", ".md", ".py", ".sql"],
    },
    tags: ["development", "code", "tier-2", "standard"],
    isPublic: true,
  },
  {
    name: "creative_generation_v1",
    version: "1.0.0",
    description: "Creative asset generation policy: enables multi-modal generation within strict budget caps. Requires approval for asset publishing and external distribution. Prohibits direct production storage overwrites.",
    category: "creative",
    allowedCapabilities: [
      "creative.generate",
      "asset.draft",
      "image.generate",
      "document.create",
      "analysis.execute",
    ],
    deniedCapabilities: [
      "production.delete",
      "credential.access",
      "billing.modify",
    ],
    requiresApproval: [
      "asset.publish",
      "distribution.external",
      "cost.override",
    ],
    constraints: {
      maxSpend: { currency: "USD", amount: "10.00" },
      maxActions: 25,
      rateLimit: { actions: 10, windowSeconds: 60 },
    },
    tags: ["creative", "generation", "multimodal", "assets"],
    isPublic: true,
  },
  {
    name: "research_analysis_v1",
    version: "1.0.0",
    description: "Autonomous research & analysis policy: enables knowledge retrieval, web search, document generation, and multi-skill synthesis. Strictly read-only on external state.",
    category: "research",
    allowedCapabilities: [
      "knowledge.read",
      "web.search",
      "analysis.execute",
      "document.create",
      "report.generate",
      "reasoning.apply",
    ],
    deniedCapabilities: [
      "repository.write",
      "credential.access",
      "production.deploy",
      "financial.transfer",
      "data.delete",
    ],
    requiresApproval: [
      "data.export",
      "external_api.call",
    ],
    constraints: {
      maxSpend: { currency: "USD", amount: "2.50" },
      maxActions: 100,
      rateLimit: { actions: 60, windowSeconds: 60 },
    },
    tags: ["research", "analysis", "knowledge", "read-only"],
    isPublic: true,
  },
  {
    name: "deployment_infrastructure_v1",
    version: "1.0.0",
    description: "Cloud deployment policy: allows plan generation, health inspection, and canary evaluation. Strictly mandates human approval for any staging or production rollout.",
    category: "deployment",
    allowedCapabilities: [
      "deployment.plan",
      "system.inspect",
      "health.check",
      "metrics.query",
      "document.create",
    ],
    deniedCapabilities: [
      "production.destroy",
      "credential.export",
      "iam.elevate",
      "secret.reveal",
    ],
    requiresApproval: [
      "deployment.execute",
      "canary.promote",
      "cluster.modify",
      "traffic.shift",
    ],
    constraints: {
      maxSpend: { currency: "USD", amount: "1.00" },
      maxActions: 20,
      rateLimit: { actions: 10, windowSeconds: 60 },
      allowedEnvironments: ["development", "preview", "staging"],
    },
    tags: ["infrastructure", "cloud", "deployment", "canary"],
    isPublic: true,
  },
  {
    name: "fintech_compliance_v1",
    version: "1.0.0",
    description: "Regulated financial technology policy: enforces PCI-DSS and SOC2 constraints. Autonomous financial transfers are prohibited. Auditing and compliance reporting require cryptographic session logging.",
    category: "financial",
    allowedCapabilities: [
      "knowledge.read",
      "financial.analyze",
      "transaction.inspect",
      "report.generate",
      "compliance.audit",
      "document.create",
    ],
    deniedCapabilities: [
      "financial.transfer",
      "cardholder_data.export",
      "credential.access",
      "account.modify",
      "ledger.override",
    ],
    requiresApproval: [
      "financial.recommend",
      "compliance.report",
      "regulatory.submit",
      "data.export",
    ],
    constraints: {
      maxSpend: { currency: "USD", amount: "5.00" },
      maxActions: 40,
      rateLimit: { actions: 20, windowSeconds: 60 },
      dataResidency: ["US", "EU", "UK"],
      encryptionRequired: true,
    },
    tags: ["fintech", "compliance", "pci-dss", "soc2", "regulated"],
    isPublic: true,
  },
  {
    name: "healthcare_clinical_v1",
    version: "1.0.0",
    description: "Regulated healthcare & clinical policy: enforces HIPAA and data privacy compliance. Prescribing and autonomous medical decisions are prohibited. Clinical drafting requires human physician review.",
    category: "healthcare",
    allowedCapabilities: [
      "knowledge.read",
      "clinical.draft",
      "literature.review",
      "protocol.inspect",
      "document.create",
      "analysis.execute",
    ],
    deniedCapabilities: [
      "medical.prescribe",
      "phi.export",
      "credential.access",
      "treatment.order",
      "patient_record.delete",
    ],
    requiresApproval: [
      "clinical.recommend",
      "medication.suggest",
      "diagnostic.assist",
      "data.export",
    ],
    constraints: {
      maxSpend: { currency: "USD", amount: "5.00" },
      maxActions: 30,
      rateLimit: { actions: 15, windowSeconds: 60 },
      dataResidency: ["US", "EU"],
      encryptionRequired: true,
      piiHandling: "sensitive",
    },
    tags: ["healthcare", "clinical", "hipaa", "regulated"],
    isPublic: true,
  },
];

async function main() {
  console.log("================================================================================");
  console.log("     SkillOS — Canonical Policy Bundles Seeder (FS-40)                         ");
  console.log("================================================================================");
  console.log(`Action: ${shouldApply ? "APPLY (Upserting to PostgreSQL)" : "PLAN (Dry Run - pass --apply to write)"}\n`);

  let seededCount = 0;

  for (const bundle of POLICY_BUNDLES) {
    const policyHash = computeCanonicalPolicyHash(bundle);
    console.log(`[POLICY] ${bundle.name} (v${bundle.version})`);
    console.log(`  Category:    ${bundle.category}`);
    console.log(`  Policy Hash: ${policyHash}`);
    console.log(`  Allowed:     ${bundle.allowedCapabilities.length} capabilities`);
    console.log(`  Denied:      ${bundle.deniedCapabilities.length} capabilities`);
    console.log(`  Approval:    ${bundle.requiresApproval.length} capabilities`);

    if (shouldApply) {
      await prisma.policyBundle.upsert({
        where: { policyHash },
        update: {
          name: bundle.name,
          version: bundle.version,
          description: bundle.description,
          allowedCapabilities: bundle.allowedCapabilities,
          deniedCapabilities: bundle.deniedCapabilities,
          requiresApproval: bundle.requiresApproval,
          constraints: bundle.constraints,
          category: bundle.category,
          tags: bundle.tags,
          isPublic: bundle.isPublic,
          isActive: true,
        },
        create: {
          name: bundle.name,
          version: bundle.version,
          description: bundle.description,
          allowedCapabilities: bundle.allowedCapabilities,
          deniedCapabilities: bundle.deniedCapabilities,
          requiresApproval: bundle.requiresApproval,
          constraints: bundle.constraints,
          policyHash,
          category: bundle.category,
          tags: bundle.tags,
          isPublic: bundle.isPublic,
          isActive: true,
        },
      });
      console.log(`  Status:      ✅ Seeded / Upserted`);
      seededCount++;
    } else {
      console.log(`  Status:      ⏳ Ready to seed`);
    }
    console.log();
  }

  console.log("================================================================================");
  console.log(`Done. Total bundles: ${POLICY_BUNDLES.length} | Processed: ${seededCount}`);
  if (!shouldApply) {
    console.log("⚠️  Dry run mode. Run with --apply to commit changes to the database.");
  }
  console.log("================================================================================\n");
}

main()
  .catch((e) => {
    console.error("Fatal error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
