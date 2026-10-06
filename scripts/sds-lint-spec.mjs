#!/usr/bin/env node
/**
 * sds:lint-spec
 *
 * Validates sds/spec/1.0/sds-1.0.json against structural integrity constraints:
 *   1. Unique component IDs
 *   2. Unique component keys
 *   3. Sequential component numbers (1 to 13)
 *   4. Rationale on every component (>= 10 characters)
 *   5. Unique rule IDs across all components
 *   6. No alias collisions (alias cannot match any canonical_heading)
 *   7. Valid rule severities ('error' | 'warn' | 'info')
 *
 * Run: node scripts/sds-lint-spec.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SPEC_PATH = path.resolve(__dirname, "../sds/spec/1.0/sds-1.0.json");

if (!fs.existsSync(SPEC_PATH)) {
  console.error(`Spec file not found at: ${SPEC_PATH}`);
  process.exit(1);
}

const spec = JSON.parse(fs.readFileSync(SPEC_PATH, "utf-8"));
const errors = [];
const warnings = [];

// 1. Unique component IDs
const ids = spec.components.map(c => c.id);
const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
if (dupIds.length > 0) {
  errors.push(`Duplicate component IDs: ${dupIds.join(", ")}`);
}

// 2. Unique component keys
const keys = spec.components.map(c => c.key);
const dupKeys = keys.filter((k, i) => keys.indexOf(k) !== i);
if (dupKeys.length > 0) {
  errors.push(`Duplicate component keys: ${dupKeys.join(", ")}`);
}

// 3. Sequential numbers 1-13
const numbers = spec.components.map(c => c.number).sort((a, b) => a - b);
const expectedNumbers = Array.from({ length: spec.components.length }, (_, i) => i + 1);
if (JSON.stringify(numbers) !== JSON.stringify(expectedNumbers)) {
  errors.push(`Component numbers are not sequential 1-${spec.components.length}: got [${numbers.join(", ")}]`);
}

// 4. Rationale on every component
spec.components.forEach(c => {
  if (!c.rationale || typeof c.rationale !== "string" || c.rationale.trim().length < 10) {
    errors.push(`Component ${c.id} (${c.key}) is missing a rationale (min 10 characters).`);
  }
});

// 5. Unique rule IDs across all components
const ruleIds = spec.components.flatMap(c => (c.rules || []).map(r => r.id));
const dupRuleIds = ruleIds.filter((id, i) => ruleIds.indexOf(id) !== i);
if (dupRuleIds.length > 0) {
  errors.push(`Duplicate rule IDs: ${dupRuleIds.join(", ")}`);
}

// 6. No alias collisions with canonical headings
const canonicalHeadings = new Set(spec.components.map(c => c.canonical_heading));
spec.components.forEach(c => {
  (c.aliases || []).forEach(alias => {
    if (canonicalHeadings.has(alias)) {
      errors.push(`Alias collision: '${alias}' in component ${c.id} matches a canonical heading.`);
    }
  });
});

// 7. Valid rule severities
const VALID_SEVERITIES = new Set(["error", "warn", "info"]);
spec.components.forEach(c => {
  (c.rules || []).forEach(rule => {
    if (!VALID_SEVERITIES.has(rule.severity)) {
      errors.push(`Invalid severity '${rule.severity}' on rule '${rule.id}' in component ${c.id}`);
    }
  });
});

if (errors.length > 0) {
  console.error("sds:lint-spec FAILED with errors:");
  errors.forEach(err => console.error(`  - ${err}`));
  process.exit(1);
}

console.log("sds:lint-spec PASS");
console.log(`  - ${spec.components.length} components checked`);
console.log(`  - ${ruleIds.length} rules checked`);
console.log("  - 0 errors, 0 warnings");
process.exit(0);
