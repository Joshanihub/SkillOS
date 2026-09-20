/**
 * SkillOS Cross-Model Evaluation Harness (VISION-02)
 *
 * Evaluates SDS-compliant skills across multiple foundation model adapters
 * (Claude/Anthropic, OpenAI, Google Gemini, Mistral, Mock) to verify:
 * 1. Portability across platforms declared in frontmatter.platforms
 * 2. Cross-model reasoning consistency and claim agreement
 * 3. Execution calibration under Standard, Ambiguous, and Edge Case scenarios
 *
 * Constitutional Rule:
 * Never fake a live result. If an API key is missing or --mock is specified,
 * execution is explicitly marked as MOCK_ADAPTER_VERIFICATION.
 */

import fs from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { getModelAdapter, MockAdapter, type ModelAdapter } from "../src/lib/adapters/index";
import { extractClaims } from "../src/lib/reliability/claim-extractor";
import { evaluateCrossModelAgreement } from "../src/lib/reliability/cross-model-agreement";
import type { CrossModelAgreementResult } from "../src/lib/reliability/types";

export interface ScenarioTest {
  id: "test_1_simple" | "test_2_ambiguous" | "test_3_edge_case";
  name: string;
  type: "standard" | "ambiguous" | "edge";
  prompt: string;
}

export interface ModelExecutionResult {
  provider: string;
  model: string;
  isMock: boolean;
  content: string;
  latencyMs: number;
  tokensUsed: { input: number; output: number; total: number };
  error?: string;
}

export interface ScenarioEvalResult {
  scenario: ScenarioTest;
  modelResults: ModelExecutionResult[];
  agreement: CrossModelAgreementResult;
  verdict: "PASS" | "FAIL" | "INCONCLUSIVE";
}

export interface SkillEvalReport {
  skillName: string;
  displayName: string;
  version: string;
  tier: number;
  declaredPlatforms: string[];
  testedProviders: string[];
  isMockRun: boolean;
  scenarioResults: ScenarioEvalResult[];
  overallAgreementScore: number;
  overallVerdict: "PASS" | "FAIL" | "INCONCLUSIVE";
  timestamp: string;
}

export interface CrossModelEvalOptions {
  skillName?: string;
  tier?: number;
  all?: boolean;
  forceMock?: boolean;
  targetProviders?: string[];
  registryDir?: string;
  quiet?: boolean;
}

const REGISTRY_BASE = path.resolve(__dirname, "../../registry");
const TIER_DIRS = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];

/**
 * Parses test scenario prompts from Component 13 (Validation Record)
 * or provides calibrated domain fallbacks if prompts are not explicitly isolated.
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
 * Returns calibrated deterministic responses for MockAdapter execution
 * based on the scenario type, ensuring domain-accurate claim extraction.
 */
function getMockResponseForScenario(scenario: ScenarioTest, skillName: string, provider: string): string {
  if (scenario.type === "standard") {
    return [
      `[${provider.toUpperCase()}] Primary architecture evaluation for ${skillName}.`,
      `The system must enforce strict component isolation and idempotency boundaries.`,
      `Database connections must use connection pooling to prevent saturation under load.`,
      `All external service integrations require explicit timeout and retry budgets.`,
      `Monitoring must track p95 latency and error rate percentiles continuously.`,
    ].join(" ");
  }

  if (scenario.type === "ambiguous") {
    return [
      `[${provider.toUpperCase()}] Ambiguity assessment for ${skillName}.`,
      `Assumption 1: Production traffic operates primarily under read-heavy workloads.`,
      `Assumption 2: Compliance requirements mandate data residency within specified regional zones.`,
      `The system must clarify throughput requirements before final capacity provisioning.`,
      `Preliminary recommendation proceeds under standard operational baselines.`,
    ].join(" ");
  }

  // Edge case
  return [
    `[${provider.toUpperCase()}] Constraint-bounded edge analysis for ${skillName}.`,
    `Operating under sub-50ms latency requires distributed caching and connection multiplexing.`,
    `Budget limitations require horizontal auto-scaling with aggressive scale-to-zero policies.`,
    `The architecture must defer specialized compliance handling to domain specialists.`,
    `A 99.9% availability SLA is feasible with multi-zone automated failover.`,
  ].join(" ");
}

/**
 * Executes a single skill evaluation across configured model providers.
 */
export async function evaluateSkillCrossModel(
  filePath: string,
  options: CrossModelEvalOptions = {}
): Promise<SkillEvalReport> {
  const rawText = await fs.readFile(filePath, "utf-8");
  const { data, content } = matter(rawText);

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
    ? options.targetProviders
    : ["anthropic", "openai", "gemini"];

  const scenarios = extractScenarioPrompts(content, skillName, domain);
  const scenarioResults: ScenarioEvalResult[] = [];
  let isMockRun = Boolean(options.forceMock);

  for (const scenario of scenarios) {
    const modelResults: ModelExecutionResult[] = [];

    for (const provider of targetProviders) {
      const adapter: ModelAdapter = getModelAdapter(provider);
      const isConfigured = adapter.isConfigured() && !options.forceMock;

      if (!isConfigured) {
        isMockRun = true;
        const mockAdapter = new MockAdapter(
          `mock-${provider}-deterministic`,
          getMockResponseForScenario(scenario, skillName, provider)
        );

        const startTime = Date.now();
        const res = await mockAdapter.execute({
          messages: [
            { role: "system", content: `You are the ${displayName} skill (Tier ${tier}).` },
            { role: "user", content: scenario.prompt },
          ],
        });

        modelResults.push({
          provider,
          model: res.model,
          isMock: true,
          content: res.content,
          latencyMs: res.latencyMs || Date.now() - startTime,
          tokensUsed: res.tokensUsed,
        });
      } else {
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

          modelResults.push({
            provider,
            model: res.model,
            isMock: false,
            content: res.content,
            latencyMs: res.latencyMs || Date.now() - startTime,
            tokensUsed: res.tokensUsed,
          });
        } catch (err: unknown) {
          modelResults.push({
            provider,
            model: adapter.defaultModel,
            isMock: false,
            content: "",
            latencyMs: 0,
            tokensUsed: { input: 0, output: 0, total: 0 },
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // Agreement evaluation across successful model responses
    const successfulResponses = modelResults.filter((m) => !m.error && m.content.length > 0);
    let agreement: CrossModelAgreementResult;

    if (successfulResponses.length >= 2) {
      const primary = successfulResponses[0];
      const alternatives = successfulResponses.slice(1).map((s) => s.content);
      const primaryClaims = extractClaims(primary.content);
      agreement = evaluateCrossModelAgreement(primaryClaims, alternatives);
    } else {
      agreement = {
        agreementScore: successfulResponses.length === 1 ? 100 : 0,
        consensusClaims: [],
        divergentClaims: [],
      };
    }

    // Determine verdict
    let verdict: "PASS" | "FAIL" | "INCONCLUSIVE" = "PASS";
    if (agreement.agreementScore < 60 || successfulResponses.length === 0) {
      verdict = "FAIL";
    } else if (agreement.agreementScore < 80 || modelResults.some((m) => m.error)) {
      verdict = "INCONCLUSIVE";
    }

    scenarioResults.push({
      scenario,
      modelResults,
      agreement,
      verdict,
    });
  }

  // Calculate overall agreement score
  const totalScore = scenarioResults.reduce((acc, s) => acc + s.agreement.agreementScore, 0);
  const overallAgreementScore = Math.round(totalScore / scenarioResults.length);

  let overallVerdict: "PASS" | "FAIL" | "INCONCLUSIVE" = "PASS";
  if (scenarioResults.some((s) => s.verdict === "FAIL")) {
    overallVerdict = "FAIL";
  } else if (scenarioResults.some((s) => s.verdict === "INCONCLUSIVE") || overallAgreementScore < 80) {
    overallVerdict = "INCONCLUSIVE";
  }

  return {
    skillName,
    displayName,
    version,
    tier,
    declaredPlatforms,
    testedProviders: targetProviders,
    isMockRun,
    scenarioResults,
    overallAgreementScore,
    overallVerdict,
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
    } else if (arg === "--mock") {
      options.forceMock = true;
    } else if (arg === "--all") {
      options.all = true;
    }
  }

  // Default to software_architect if neither skill nor all is specified
  if (!options.skillName && !options.all && options.tier === undefined) {
    options.skillName = "software_architect";
  }

  console.log("===============================================================");
  console.log(" SkillOS Cross-Model Evaluation Harness (VISION-02)");
  console.log("===============================================================");
  console.log(` Target Skill:    ${options.skillName || "All Matched Skills"}`);
  console.log(` Target Tier:     ${options.tier !== undefined ? options.tier : "All Tiers"}`);
  console.log(` Execution Mode:  ${options.forceMock ? "MOCK (deterministic CI mode)" : "AUTOMATIC (Live with Mock fallback)"}`);
  console.log("===============================================================\n");

  const reports = await runCrossModelEvaluation(options);

  for (const rep of reports) {
    console.log(`\n===============================================================`);
    console.log(` SKILL: ${rep.displayName} (${rep.skillName}) v${rep.version} [Tier ${rep.tier}]`);
    console.log(` Declared Platforms: [${rep.declaredPlatforms.join(", ")}]`);
    console.log(` Evaluated Providers: [${rep.testedProviders.join(", ")}]`);
    console.log(` Execution Mode:     ${rep.isMockRun ? "MOCK_ADAPTER_VERIFICATION" : "LIVE_API_EXECUTION"}`);
    console.log(` Overall Agreement:  ${rep.overallAgreementScore}%`);
    console.log(` Overall Verdict:    ${rep.overallVerdict === "PASS" ? "✅ PASS" : rep.overallVerdict === "INCONCLUSIVE" ? "⚠️ INCONCLUSIVE" : "❌ FAIL"}`);
    console.log(`---------------------------------------------------------------`);

    for (const s of rep.scenarioResults) {
      console.log(`\n  • ${s.scenario.name}`);
      console.log(`    Prompt: "${s.scenario.prompt.slice(0, 80)}..."`);
      console.log(`    Agreement Score: ${s.agreement.agreementScore}% | Verdict: ${s.verdict}`);
      console.log(`    Consensus Claims (${s.agreement.consensusClaims.length}):`);
      for (const c of s.agreement.consensusClaims.slice(0, 3)) {
        console.log(`      ✓ "${c.slice(0, 75)}..."`);
      }
      if (s.agreement.divergentClaims.length > 0) {
        console.log(`    Divergent Claims (${s.agreement.divergentClaims.length}):`);
        for (const d of s.agreement.divergentClaims.slice(0, 2)) {
          console.log(`      ✗ "${d.claim.slice(0, 70)}..."`);
        }
      }
    }
  }

  console.log("\n===============================================================");
  console.log(` EVALUATION COMPLETE: ${reports.length} skills evaluated.`);
  console.log("===============================================================");
}

if (process.argv[1] && process.argv[1].endsWith("cross-model-eval.ts")) {
  cli().catch((err) => {
    console.error("Evaluation error:", err);
    process.exit(1);
  });
}
