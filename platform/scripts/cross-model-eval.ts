/**
 * SkillOS Labs Inc Cross-Model Evaluation Harness (VISION-02)
 *
 * Runs three live prompts through configured model adapters and reports
 * descriptive lexical overlap between responses. This does not verify skill
 * quality, factual accuracy, provider independence, or execution calibration.
 *
 * Constitutional Rule:
 * Never fake a live result. Missing or unavailable providers produce an
 * inconclusive/failed evidence record; they never receive synthetic output.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { parseMarkdownFrontmatter } from "../src/lib/markdown-frontmatter";
import { getModelAdapter, type ModelAdapter } from "../src/lib/adapters/index";
import { extractClaims } from "../src/lib/reliability/claim-extractor";
import { measureResponseOverlap } from "../src/lib/reliability/response-overlap";
import type { ResponseOverlapResult } from "../src/lib/reliability/types";

export interface ScenarioTest {
  id: "test_1_simple" | "test_2_ambiguous" | "test_3_edge_case";
  name: string;
  type: "standard" | "ambiguous" | "edge";
  prompt: string;
}

export interface ModelExecutionResult {
  provider: string;
  model: string;
  content: string;
  latencyMs: number;
  tokensUsed: { input: number; output: number; total: number };
  error?: string;
}

export interface ScenarioEvalResult {
  scenario: ScenarioTest;
  modelResults: ModelExecutionResult[];
  responseOverlap: ResponseOverlapResult;
}

export interface SkillEvalReport {
  skillName: string;
  displayName: string;
  version: string;
  tier: number;
  declaredPlatforms: string[];
  requestedProviders: string[];
  scenarioResults: ScenarioEvalResult[];
  measuredScenarioCount: number;
  overallLexicalOverlapPercent: number | null;
  timestamp: string;
}

export interface CrossModelEvalOptions {
  skillName?: string;
  tier?: number;
  all?: boolean;
  targetProviders?: string[];
  registryDir?: string;
  quiet?: boolean;
}

const REGISTRY_BASE = path.resolve(__dirname, "../../registry");
const TIER_DIRS = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];

/**
 * Parses test scenario prompts from Component 13 (Validation Record)
 * or provides generic fallback prompts. Those fallback prompts are not
 * validated for domain coverage or production representativeness.
 */
export function extractScenarioPrompts(content: string, skillName: string, domain: string): ScenarioTest[] {
  const tests: ScenarioTest[] = [];

  // Match test_1 prompt
  const p1Match = content.match(/test_1[^\n]*:[\s\S]*?prompt:\s*["']?([^"'\n\r]+)["']?/i);
  // Match test_2 prompt
  const p2Match = content.match(/test_2[^\n]*:[\s\S]*?prompt:\s*["']?([^"'\n\r]+)["']?/i);
  // Match test_3 prompt
  const p3Match = content.match(/test_3[^\n]*:[\s\S]*?prompt:\s*["']?([^"'\n\r]+)["']?/i);

  tests.push({
    id: "test_1_simple",
    name: "Scenario 1: Standard / Simple Request",
    type: "standard",
    prompt: p1Match?.[1]?.trim() || `Design and explain a standard production ${domain} solution for ${skillName}.`,
  });

  tests.push({
    id: "test_2_ambiguous",
    name: "Scenario 2: Ambiguous Real-World Request",
    type: "ambiguous",
    prompt: p2Match?.[1]?.trim() || `We need to scale our system rapidly. What should we do first with ${skillName}?`,
  });

  tests.push({
    id: "test_3_edge_case",
    name: "Scenario 3: Edge Case & Constraint-Heavy Request",
    type: "edge",
    prompt: p3Match?.[1]?.trim() || `Design a high-throughput, low-latency ${domain} architecture with sub-50ms constraints and extreme budget limits.`,
  });

  return tests;
}

/**
 * Executes a single skill evaluation across configured model providers.
 */
export async function evaluateSkillCrossModel(
  filePath: string,
  options: CrossModelEvalOptions = {}
): Promise<SkillEvalReport> {
  const rawText = await fs.readFile(filePath, "utf-8");
  const { data, content } = parseMarkdownFrontmatter(rawText);

  const skillName = String(data.skill_name || path.basename(filePath, ".md"));
  const displayName = String(data.display_name || skillName);
  const version = String(data.version || "1.0.0");
  const tier = parseInt(String(data.tier ?? 0), 10);
  const domain = String(data.domain || "General");

  const declaredPlatforms: string[] = Array.isArray(data.platforms)
    ? data.platforms.map(String)
    : ["universal"];

  // Map declared platforms or options to standard provider keys
  const targetProviders = options.targetProviders && options.targetProviders.length > 0
    ? [...new Set(options.targetProviders)]
    : ["anthropic", "openai", "gemini"];

  const scenarios = extractScenarioPrompts(content, skillName, domain);
  const scenarioResults: ScenarioEvalResult[] = [];

  for (const scenario of scenarios) {
    const modelResults: ModelExecutionResult[] = [];

    for (const provider of targetProviders) {
      let adapter: ModelAdapter;
      try {
        adapter = getModelAdapter(provider);
      } catch (error) {
        modelResults.push({ provider, model: "unconfigured", content: "", latencyMs: 0, tokensUsed: { input: 0, output: 0, total: 0 }, error: error instanceof Error ? error.message : String(error) });
        continue;
      }
      if (!adapter.isConfigured()) {
        modelResults.push({ provider, model: adapter.defaultModel, content: "", latencyMs: 0, tokensUsed: { input: 0, output: 0, total: 0 }, error: `Provider '${provider}' is not configured.` });
        continue;
      }
      try {
        const startTime = Date.now();
        const res = await adapter.execute({
          messages: [
            { role: "system", content: `You are operating as the ${displayName} skill under SDS v1.1.` },
            { role: "user", content: scenario.prompt },
          ],
          maxTokens: 1024,
          temperature: 0.2,
        });
        modelResults.push({ provider, model: res.model, content: res.content, latencyMs: res.latencyMs || Date.now() - startTime, tokensUsed: res.tokensUsed });
      } catch (err: unknown) {
        modelResults.push({ provider, model: adapter.defaultModel, content: "", latencyMs: 0, tokensUsed: { input: 0, output: 0, total: 0 }, error: err instanceof Error ? err.message : String(err) });
      }
    }

    // Compare only distinct configured provider names with successful outputs.
    // Provider identity does not establish model independence.
    const successfulResponses = modelResults.filter((m) => !m.error && m.content.length > 0);
    let responseOverlap: ResponseOverlapResult;

    if (new Set(successfulResponses.map((response) => response.provider)).size >= 2) {
      const primary = successfulResponses[0];
      const alternatives = successfulResponses.slice(1).map((s) => s.content);
      const primaryClaims = extractClaims(primary.content);
      responseOverlap = measureResponseOverlap(primaryClaims, alternatives);
    } else {
      responseOverlap = measureResponseOverlap([], []);
    }

    scenarioResults.push({
      scenario,
      modelResults,
      responseOverlap,
    });
  }

  const measuredResults = scenarioResults
    .map((scenario) => scenario.responseOverlap.lexicalOverlapPercent)
    .filter((score): score is number => score !== null);
  const overallLexicalOverlapPercent = measuredResults.length > 0
    ? Math.round(measuredResults.reduce((sum, score) => sum + score, 0) / measuredResults.length)
    : null;

  return {
    skillName,
    displayName,
    version,
    tier,
    declaredPlatforms,
    requestedProviders: targetProviders,
    scenarioResults,
    measuredScenarioCount: measuredResults.length,
    overallLexicalOverlapPercent,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Locates matching skill markdown files from the registry.
 */
export async function findSkillFiles(registryDir: string, options: CrossModelEvalOptions): Promise<string[]> {
  const matchedFiles: string[] = [];

  for (const tier of TIER_DIRS) {
    if (options.tier !== undefined && tier !== `tier-${options.tier}`) {
      continue;
    }
    const dir = path.join(registryDir, tier);
    try {
      const files = await fs.readdir(dir);
      for (const f of files) {
        if (!f.endsWith(".md") || f === "README.md") continue;
        if (options.skillName) {
          const baseName = f.replace(/\.md$/, "");
          const cleanName = baseName.replace(/-v\d+\.\d+\.\d+$/, "").replace(/-/g, "_");
          const targetClean = options.skillName.replace(/-/g, "_");
          if (cleanName !== targetClean && baseName !== options.skillName) {
            continue;
          }
        }
        matchedFiles.push(path.join(dir, f));
      }
    } catch {
      // directory does not exist
    }
  }

  return matchedFiles;
}

/**
 * Main execution harness runner.
 */
export async function runCrossModelEvaluation(options: CrossModelEvalOptions = {}): Promise<SkillEvalReport[]> {
  const registryDir = options.registryDir || REGISTRY_BASE;
  const files = await findSkillFiles(registryDir, options);

  if (files.length === 0) {
    throw new Error(`No skill files matched criteria: ${JSON.stringify(options)}`);
  }

  const reports: SkillEvalReport[] = [];
  for (const f of files) {
    const report = await evaluateSkillCrossModel(f, options);
    reports.push(report);
  }

  return reports;
}

// ─── CLI Entrypoint ──────────────────────────────────────────────────────────

async function cli() {
  const args = process.argv.slice(2);
  const options: CrossModelEvalOptions = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--skill" && args[i + 1]) {
      options.skillName = args[++i];
    } else if (arg === "--tier" && args[i + 1]) {
      options.tier = parseInt(args[++i], 10);
    } else if (arg === "--all") {
      options.all = true;
    }
  }

  // Default to software_architect if neither skill nor all is specified
  if (!options.skillName && !options.all && options.tier === undefined) {
    options.skillName = "software_architect";
  }

  console.log("===============================================================");
  console.log(" SkillOS Labs Inc Provider Response-Overlap Harness (VISION-02)");
  console.log("===============================================================");
  console.log(` Target Skill:        ${options.skillName || "All Matched Skills"}`);
  console.log(` Target Tier:         ${options.tier !== undefined ? options.tier : "All Tiers"}`);
  console.log(" Execution Mode:      LIVE PROVIDERS ONLY (model API calls may incur provider cost)");
  console.log(" Metric:              Lexical response overlap only; not quality, accuracy, or independent agreement");
  console.log("===============================================================\n");

  const reports = await runCrossModelEvaluation(options);

  for (const rep of reports) {
    console.log(`\n===============================================================`);
    console.log(` SKILL: ${rep.displayName} (${rep.skillName}) v${rep.version} [Tier ${rep.tier}]`);
    console.log(` Declared Platforms: [${rep.declaredPlatforms.join(", ")}]`);
    console.log(` Requested Providers: [${rep.requestedProviders.join(", ")}]`);
    console.log(" Execution Mode:     LIVE_API_EXECUTION");
    console.log(` Measured Scenarios: ${rep.measuredScenarioCount}/${rep.scenarioResults.length}`);
    console.log(` Mean Lexical Overlap: ${rep.overallLexicalOverlapPercent === null ? "not measured" : `${rep.overallLexicalOverlapPercent}%`}`);
    console.log(`---------------------------------------------------------------`);

    for (const s of rep.scenarioResults) {
      console.log(`\n  • ${s.scenario.name}`);
      console.log(`    Prompt: "${s.scenario.prompt.slice(0, 80)}..."`);
      console.log(`    Lexical overlap: ${s.responseOverlap.lexicalOverlapPercent === null ? "not measured" : `${s.responseOverlap.lexicalOverlapPercent}%`}`);
      console.log(`    Overlapping claims (${s.responseOverlap.overlappingClaims.length}):`);
      for (const c of s.responseOverlap.overlappingClaims.slice(0, 3)) {
        console.log(`      ✓ "${c.slice(0, 75)}..."`);
      }
      if (s.responseOverlap.claimsWithoutOverlap.length > 0) {
        console.log(`    Claims without a lexical match (${s.responseOverlap.claimsWithoutOverlap.length}):`);
        for (const d of s.responseOverlap.claimsWithoutOverlap.slice(0, 2)) {
          console.log(`      · "${d.claim.slice(0, 70)}..."`);
        }
      }
    }
  }

  console.log("\n===============================================================");
  console.log(` EVALUATION COMPLETE: ${reports.length} skills processed; response overlap is descriptive only.`);
  console.log("===============================================================");
}

if (process.argv[1] && process.argv[1].endsWith("cross-model-eval.ts")) {
  cli().catch((err) => {
    console.error("Evaluation error:", err);
    process.exit(1);
  });
}
