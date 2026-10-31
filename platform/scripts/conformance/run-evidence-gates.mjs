#!/usr/bin/env node

/**
 * SkillOS Autonomous Evidence Gate Runner (FS-21)
 *
 * Executes the 6 Platform Evidence Gates locally or in containerized self-hosted CI runners:
 * 1. Security Audit
 * 2. Build Verification
 * 3. Test Suite
 * 4. Schema Validation
 * 5. Registry & SDS Compliance
 * 6. Mutation Testing
 *
 * Generates canonical `evidence-report.md` for auditability and release readiness.
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(__dirname, "../..");
const repoRoot = path.resolve(platformRoot, "..");

function getGitCommitSha() {
  try {
    return execSync("git rev-parse HEAD", { cwd: repoRoot, encoding: "utf8" }).trim();
  } catch {
    return process.env.GITHUB_SHA || "unknown-commit";
  }
}

function runStep(name, command, cwd = platformRoot, envOverride = {}) {
  const start = Date.now();
  console.log(`\n▶ [Gate] ${name}`);
  console.log(`  $ ${command}`);
  try {
    execSync(command, {
      cwd,
      stdio: "inherit",
      env: { ...process.env, ...envOverride },
    });
    const elapsed = ((Date.now() - start) / 1000).toFixed(2);
    console.log(`✔ [Gate] ${name} PASSED (${elapsed}s)`);
    return { name, status: "success", elapsed };
  } catch (error) {
    const elapsed = ((Date.now() - start) / 1000).toFixed(2);
    console.error(`❌ [Gate] ${name} FAILED (${elapsed}s)`);
    return { name, status: "failure", elapsed, error: error.message };
  }
}

async function main() {
  console.log("═══════════════════════════════════════════════════════════════");
  console.log(" SkillOS Platform Evidence Gates — Autonomous Conformance Runner");
  console.log("═══════════════════════════════════════════════════════════════");

  const commitSha = getGitCommitSha();
  const startTime = new Date().toISOString();
  console.log(`Commit:    ${commitSha}`);
  console.log(`Timestamp: ${startTime}`);
  console.log(`Root:      ${platformRoot}`);

  const results = {};

  // 1. Security Audit Gate
  console.log("\n─── Gate 1: Security & Dependency Audit ───────────────────────");
  const secRes = runStep("Security Audit", "npm audit --omit=dev --audit-level=high");
  results.securityAudit = secRes.status;

  // 2. Build Verification Gate
  console.log("\n─── Gate 2: Build & TypeScript Verification ───────────────────");
  const genRes = runStep("Prisma Client Generation", "npx prisma generate");
  const tscRes = runStep("TypeScript Type Check", "npx tsc --noEmit");
  results.buildVerification = (genRes.status === "success" && tscRes.status === "success") ? "success" : "failure";

  // 3. Schema Validation Gate
  console.log("\n─── Gate 3: Schema Validation ─────────────────────────────────");
  const schemaRes = runStep("Prisma Schema Validation", "npx prisma validate");
  results.schemaValidation = schemaRes.status;

  // 4. Registry & SDS Compliance Gate
  console.log("\n─── Gate 4: Registry & SDS Compliance ─────────────────────────");
  const sdsCheckRes = runStep("SDS Component Validation", "node ../scripts/sds-check.mjs");
  const sdsLintRes = runStep("SDS Spec Linting", "node ../scripts/sds-lint-spec.mjs");
  results.registryCompliance = (sdsCheckRes.status === "success" && sdsLintRes.status === "success") ? "success" : "failure";

  // 5. Mutation Testing Gate
  console.log("\n─── Gate 5: Security Mutation Probes ──────────────────────────");
  const mutationRes = runStep("Security Mutation Probes", "node scripts/conformance/mutation-probes.mjs");
  results.mutationTesting = mutationRes.status;

  // 6. Test Suite Gate (Core Offline / Unit Suites)
  console.log("\n─── Gate 6: Core Evidence Test Suite ──────────────────────────");
  const testGrounding = runStep("Grounding & Guardrails", "npm run test:grounding");
  const testAdapters = runStep("Multi-Provider Adapters", "npm run test:adapters");
  const testPricing = runStep("Pricing & Cost Controls", "npm run test:pricing");
  const testAudit = runStep("Decision Audit Stream", "npm run test:decision-audit-stream");
  const testDocs = runStep("Documentation Propagation", "npm run test:documentation-propagation");

  const coreTestsPass = [testGrounding, testAdapters, testPricing, testAudit, testDocs].every(
    (t) => t.status === "success"
  );
  results.testSuite = coreTestsPass ? "success" : "failure";

  // Generate Evidence Report
  console.log("\n─── Generating Platform Evidence Report ───────────────────────");
  const allPassed = Object.values(results).every((status) => status === "success");

  const report = [
    `# SkillOS Platform Evidence Report`,
    `Generated: ${new Date().toUTCString()}`,
    `Commit: ${commitSha}`,
    ``,
    `## Gate Results`,
    `- Security Audit: ${results.securityAudit}`,
    `- Build Verification: ${results.buildVerification}`,
    `- Test Suite: ${results.testSuite}`,
    `- Schema Validation: ${results.schemaValidation}`,
    `- Registry Compliance: ${results.registryCompliance}`,
    `- Mutation Testing: ${results.mutationTesting}`,
    ``,
    allPassed ? `✅ **ALL GATES PASSED** - Safe to merge` : `❌ **GATES FAILED** - Do not merge`,
    ``,
  ].join("\n");

  const reportPath = path.resolve(repoRoot, "evidence-report.md");
  fs.writeFileSync(reportPath, report, "utf8");
  console.log(`📄 Evidence report written to: ${reportPath}`);

  console.log("\n═══════════════════════════════════════════════════════════════");
  console.log(` SUMMARY: ${allPassed ? "ALL 6 GATES PASSED (GREEN)" : "SOME GATES FAILED (RED)"}`);
  console.log("═══════════════════════════════════════════════════════════════\n");

  if (!allPassed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error running evidence gates:", err);
  process.exit(1);
});
