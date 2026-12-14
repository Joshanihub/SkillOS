#!/usr/bin/env node
/**
 * scripts/generate-project-state.mjs
 *
 * Deterministically generates docs/PROJECT-STATE.md from:
 * - docs/facts.json
 * - IMPLEMENTATION_LEDGER.md
 * - evidence/MANIFEST.json
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

const factsPath = path.join(rootDir, "docs", "facts.json");
const ledgerPath = path.join(rootDir, "IMPLEMENTATION_LEDGER.md");
const outPath = path.join(rootDir, "docs", "PROJECT-STATE.md");

const facts = JSON.parse(fs.readFileSync(factsPath, "utf8"));
const ledgerLines = fs.readFileSync(ledgerPath, "utf8").split(/\r?\n/);

function mapStatus(rawStatus) {
  const s = rawStatus.trim().toUpperCase();
  if (s === "VERIFIED") return "VERIFIED";
  if (s === "EXECUTED") return "PARTIAL";
  if (s === "WRITTEN") return "IMPLEMENTED";
  if (s === "INCONCLUSIVE") return "PARTIAL";
  return "NOT STARTED";
}

const rows = [];
let idx = 1;
for (const line of ledgerLines) {
  if (!line.startsWith("|")) continue;
  const cells = line.split("|").slice(1, -1).map((c) => c.trim());
  if (cells.length < 5) continue;
  // Match 5-column inventory rows: Feature | Key file(s) | Status | Evidence type | Evidence
  const [feature, files, status, evidenceType, evidence] = cells;
  if (
    feature === "Feature" ||
    feature === "---" ||
    feature.startsWith(":---") ||
    !["WRITTEN", "EXECUTED", "VERIFIED", "INCONCLUSIVE"].includes(status.toUpperCase())
  ) {
    continue;
  }
  const id = `PS-${String(idx).padStart(3, "0")}`;
  idx += 1;
  rows.push({
    id,
    feature: `${feature} (${files})`,
    status: mapStatus(status),
    evidence: `[${evidenceType}] ${evidence}`,
    lastVerified: facts.lastVerifiedAt || "unknown",
    owner: "Joshua",
  });
}

const header = [
  "# SkillOS Project State Ledger",
  "",
  `> **Auto-generated** by \`scripts/generate-project-state.mjs\` from \`IMPLEMENTATION_LEDGER.md\` and \`docs/facts.json\`. Do not edit by hand.`,
  `> **Generated at:** ${new Date().toISOString()}`,
  `> **Facts Baseline Commit:** \`${facts.lastVerifiedCommit}\` (${facts.lastVerifiedAt})`,
  "",
  "## System Facts Summary",
  "",
  "| Fact | Value | Source |",
  "|---|---|---|",
  ...Object.values(facts.facts).map(
    (f) => `| \`${f.id}\` | \`${f.value}\` | \`${f.source}\` |`
  ),
  "",
  "## Feature State",
  "",
  "| id | feature | status | evidence | last verified | owner |",
  "|---|---|---|---|---|---|",
  ...rows.map(
    (r) =>
      `| ${r.id} | ${r.feature.replace(/\|/g, "\\|")} | ${r.status} | ${r.evidence.replace(/\|/g, "\\|")} | ${r.lastVerified} | ${r.owner} |`
  ),
  "",
];

fs.writeFileSync(outPath, header.join("\n"), "utf8");
console.log(`[generate-project-state] Wrote ${rows.length} rows to ${outPath}`);
