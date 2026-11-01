#!/usr/bin/env node

/**
 * scripts/reports/skill-detector-report.ts
 *
 * Deterministic SDS Component-aware detector and conformance report.
 *
 * Scans all Skill Definition Standard (SDS v1.1) markdown artifacts across
 * registry/tier-0 through registry/tier-4. Parses exact Component headers:
 *   - Component 7:  Failure Mode Library (counts numbered items or bullet lines)
 *   - Component 13: Validation Record (counts test scenarios: test_*, scenario_*, or numbered tests)
 *   - Component 6:  Constraint Matrix
 *   - Component 8:  Quality Gates
 *
 * Outputs tabular counts and evaluates against quality floors:
 *   - Failure Mode Floor: >= 15 failure modes
 *   - Test Scenario Floor: >= 3 test scenarios
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, basename } from "node:path";

interface SkillAuditRow {
  slug: string;
  tier: number;
  fileName: string;
  failureModes: number;
  scenarios: number;
  hasConstraintMatrix: boolean;
  hasQualityGates: boolean;
  passesFloor: boolean;
}

const REGISTRY_DIR = resolve(process.cwd(), "../registry");
const TIER_DIRS = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];

function getMarkdownFiles(dir: string): string[] {
  try {
    const entries = readdirSync(dir);
    const files: string[] = [];
    for (const entry of entries) {
      const fullPath = join(dir, entry);
      const stat = statSync(fullPath);
      if (stat.isFile() && entry.endsWith(".md")) {
        files.push(fullPath);
      }
    }
    return files;
  } catch {
    return [];
  }
}

function parseSkill(filePath: string, tier: number): SkillAuditRow {
  const content = readFileSync(filePath, "utf-8");
  const fileName = basename(filePath);
  const slug = fileName.replace(/-v\d+\.\d+\.\d+\.md$/, "");

  // Extract Component 7: Failure Mode Library
  // Section starts at "## Component 7" and ends at the next "## Component" or "## "
  const comp7Match = content.match(/##\s+Component\s+7:[^\n]*\r?\n([\s\S]*?)(?=\r?\n##\s+(?:Component|\w)|$)/i);
  let failureModes = 0;
  if (comp7Match && comp7Match[1]) {
    const comp7Body = comp7Match[1];
    // Count numbered list items (e.g. "1. **Title**" or "1. Title") or bullet points ("- **Title**")
    const numberedMatches = comp7Body.match(/^\s*(?:\d+\.|\*|-)\s+/gm);
    failureModes = numberedMatches ? numberedMatches.length : 0;
  }

  // Extract Component 13: Validation Record
  const comp13Match = content.match(/##\s+Component\s+13:[^\n]*\r?\n([\s\S]*?)(?=\r?\n##\s+(?:Component|\w)|$)/i);
  let scenarios = 0;
  if (comp13Match && comp13Match[1]) {
    const comp13Body = comp13Match[1];
    // Count test cases in YAML or markdown format: "test_1_*:", "test_*:", "scenario_*:", or "### Test 1"
    const yamlTestMatches = comp13Body.match(/^\s*(?:test_\w+|scenario_\w+)\s*:/gm);
    const mdTestMatches = comp13Body.match(/###\s+(?:Test|Scenario)\s+\d+/gi);
    const numberedMatches = comp13Body.match(/^\s*\d+\.\s+\*\*Test/gm);

    const yamlCount = yamlTestMatches ? yamlTestMatches.length : 0;
    const mdCount = mdTestMatches ? mdTestMatches.length : 0;
    const numCount = numberedMatches ? numberedMatches.length : 0;

    scenarios = Math.max(yamlCount, mdCount, numCount);
  }

  const hasConstraintMatrix = /##\s+Component\s+6:/i.test(content);
  const hasQualityGates = /##\s+Component\s+8:/i.test(content);

  const passesFloor = failureModes >= 15 && scenarios >= 3;

  return {
    slug,
    tier,
    fileName,
    failureModes,
    scenarios,
    hasConstraintMatrix,
    hasQualityGates,
    passesFloor,
  };
}

export function runSkillDetectorReport(): {
  rows: SkillAuditRow[];
  total: number;
  belowFailureFloor: number;
  belowScenarioFloor: number;
} {
  const rows: SkillAuditRow[] = [];

  for (let tier = 0; tier <= 4; tier++) {
    const tierDir = join(REGISTRY_DIR, TIER_DIRS[tier]);
    const files = getMarkdownFiles(tierDir);
    for (const file of files) {
      rows.push(parseSkill(file, tier));
    }
  }

  const belowFailureFloor = rows.filter((r) => r.failureModes < 15).length;
  const belowScenarioFloor = rows.filter((r) => r.scenarios < 3).length;

  return {
    rows,
    total: rows.length,
    belowFailureFloor,
    belowScenarioFloor,
  };
}

// Direct CLI execution
if (process.argv[1]?.endsWith("skill-detector-report.ts")) {
  console.log("═══════════════════════════════════════════════════════════════════════════════");
  console.log("              SkillOS Skill Definition Standard (SDS) Detector Report           ");
  console.log("═══════════════════════════════════════════════════════════════════════════════\n");

  const { rows, total, belowFailureFloor, belowScenarioFloor } = runSkillDetectorReport();

  console.log(`Audited ${total} total skills on disk across tiers 0–4:\n`);
  console.log(
    "Tier | Skill Slug                                 | Fail Modes | Scenarios | Floor Met?"
  );
  console.log(
    "─────┼────────────────────────────────────────────┼────────────┼───────────┼───────────"
  );

  for (const r of rows) {
    const tierStr = `T${r.tier}`.padEnd(4);
    const slugStr = r.slug.padEnd(42);
    const fmStr = `${r.failureModes}`.padStart(10);
    const scStr = `${r.scenarios}`.padStart(9);
    const passStr = r.passesFloor ? "    PASS   " : "    FAIL   ";
    console.log(`${tierStr} │ ${slugStr} │ ${fmStr} │ ${scStr} │${passStr}`);
  }

  console.log("\n═══════════════════════════════════════════════════════════════════════════════");
  console.log(`TOTAL SKILLS:             ${total}`);
  console.log(`BELOW FAILURE FLOOR (<15): ${belowFailureFloor} / ${total}`);
  console.log(`BELOW SCENARIO FLOOR (<3): ${belowScenarioFloor} / ${total}`);
  console.log("═══════════════════════════════════════════════════════════════════════════════\n");
}

