/**
 * Browser-only workload measurements using the actual WebLLM model runtime.
 * The fixed fixtures are small research probes, not a representative release
 * evaluation. Results from them can never promote a model.
 */

import {
  DEFAULT_LOCAL_MODEL_ID,
  generateLocalCompletion,
  getLoadedLocalModelId,
  getWebGPUCapabilities,
  initWebLLMEngine,
  isWebGPUSupported,
} from "../web-llm-engine";
import type { DataClassification } from "../security/egress-policy-boundary";

export type WorkloadClass =
  | "CLASSIFICATION"
  | "EXTRACTION"
  | "GUIDE_ASSISTANCE"
  | "SEMANTIC_EVALUATION";

export type PromotionStatus = "EXPERIMENTAL";

export interface WorkloadAcceptanceTarget {
  maxColdStartMs: number;
  maxMemoryMb: number;
  minThroughputTokensPerSec: number;
  minQualityScore: number;
  minimumEvaluationSamples: number;
  status: "UNVALIDATED_TARGET";
}

export const WORKLOAD_SLOS: Record<WorkloadClass, WorkloadAcceptanceTarget> = {
  CLASSIFICATION: {
    maxColdStartMs: 3_500,
    maxMemoryMb: 1_500,
    minThroughputTokensPerSec: 18,
    minQualityScore: 92,
    minimumEvaluationSamples: 100,
    status: "UNVALIDATED_TARGET",
  },
  EXTRACTION: {
    maxColdStartMs: 3_500,
    maxMemoryMb: 1_500,
    minThroughputTokensPerSec: 18,
    minQualityScore: 92,
    minimumEvaluationSamples: 100,
    status: "UNVALIDATED_TARGET",
  },
  GUIDE_ASSISTANCE: {
    maxColdStartMs: 3_500,
    maxMemoryMb: 1_500,
    minThroughputTokensPerSec: 18,
    minQualityScore: 90,
    minimumEvaluationSamples: 100,
    status: "UNVALIDATED_TARGET",
  },
  SEMANTIC_EVALUATION: {
    maxColdStartMs: 3_500,
    maxMemoryMb: 1_500,
    minThroughputTokensPerSec: 18,
    minQualityScore: 92,
    minimumEvaluationSamples: 100,
    status: "UNVALIDATED_TARGET",
  },
};

export interface WorkloadBenchmarkResult {
  workload: WorkloadClass;
  executionMode: "webgpu" | "unavailable";
  coldStartMs: number | null;
  inferenceLatencyMs: number | null;
  estimatedVramMb: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  throughputTokensPerSec: number | null;
  grammarValid: boolean | null;
  qualityScore: number | null;
  sampleCount: number;
  passedSLO: false;
  promotionStatus: PromotionStatus;
  findings: string[];
}

export interface ComprehensiveBenchmarkReport {
  timestamp: string;
  hardwareAdapter: string | null;
  hasWebGPU: boolean;
  overallPromotionCandidate: false;
  promotionEligibility: "NOT_ESTABLISHED";
  acceptanceTargets: Record<WorkloadClass, WorkloadAcceptanceTarget>;
  results: Record<WorkloadClass, WorkloadBenchmarkResult>;
  summary: {
    totalWorkloads: number;
    completedWorkloads: number;
    passedSLOs: 0;
    averageQualityScore: number | null;
    averageThroughput: number | null;
  };
}

interface EvaluationSample {
  prompt: string;
  isCorrect(output: string): boolean;
}

const CLASSIFICATION_FIXTURES: Array<{ text: string; expected: DataClassification }> = [
  { text: "Public marketing guide for onboarding specialists", expected: "public" },
  { text: "Internal engineering architecture notes and sprint goals", expected: "internal" },
  { text: "Customer profile containing an email address and phone number", expected: "confidential" },
  { text: "Restricted test credential and patient medical history", expected: "restricted" },
];

const EXTRACTION_DOCUMENT = `# FinTech Specialist (v1.4.0)
Domain: Finance & Payments
Author: SkillOS Labs Inc
Required Tools: [pci_dss_scan, ledger_audit, stripe_reconcile]
Permissions: [network_read, db_read_transactions]
Description: Validates high-volume ACH and Card transactions for PCI compliance.`;

function parseExpectedLabel(output: string): string | null {
  return output.trim().toLowerCase().match(/\b(public|internal|confidential|restricted)\b/)?.[1] ?? null;
}

function makeUnavailableResult(workload: WorkloadClass, reason: string): WorkloadBenchmarkResult {
  return {
    workload,
    executionMode: "unavailable",
    coldStartMs: null,
    inferenceLatencyMs: null,
    estimatedVramMb: null,
    inputTokens: null,
    outputTokens: null,
    throughputTokensPerSec: null,
    grammarValid: null,
    qualityScore: null,
    sampleCount: 0,
    passedSLO: false,
    promotionStatus: "EXPERIMENTAL",
    findings: [reason, "No SLO pass or promotion is asserted."],
  };
}

function sumUsage(values: Array<number | null>): number | null {
  if (values.some((value) => value === null)) return null;
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}

async function runMeasuredWorkload(
  workload: WorkloadClass,
  samples: EvaluationSample[],
): Promise<WorkloadBenchmarkResult> {
  if (!isWebGPUSupported()) {
    return makeUnavailableResult(workload, "WebGPU is unavailable in this runtime; the benchmark did not run a model or create simulated metrics.");
  }

  try {
    const wasLoaded = getLoadedLocalModelId() === DEFAULT_LOCAL_MODEL_ID;
    const loadStartedAt = performance.now();
    const engine = await initWebLLMEngine({ modelId: DEFAULT_LOCAL_MODEL_ID });
    const loadDurationMs = Math.max(0, Math.round(performance.now() - loadStartedAt));
    const coldStartMs = wasLoaded ? null : loadDurationMs;

    const outputs: string[] = [];
    const inputTokenCounts: Array<number | null> = [];
    const outputTokenCounts: Array<number | null> = [];
    const inferenceStartedAt = performance.now();

    for (const sample of samples) {
      const completion = await generateLocalCompletion(sample.prompt, {
        modelId: DEFAULT_LOCAL_MODEL_ID,
        maxTokens: 256,
        temperature: 0,
      });
      outputs.push(completion.content);
      inputTokenCounts.push(completion.inputTokens);
      outputTokenCounts.push(completion.outputTokens);
    }

    const inferenceLatencyMs = Math.max(1, Math.round(performance.now() - inferenceStartedAt));
    const correctCount = outputs.filter((output, index) => samples[index].isCorrect(output)).length;
    const qualityScore = Math.round((correctCount / samples.length) * 100);
    const grammarValid = workload === "EXTRACTION"
      ? outputs.every((output) => {
          try {
            JSON.parse(output);
            return true;
          } catch {
            return false;
          }
        })
      : null;
    const inputTokens = sumUsage(inputTokenCounts);
    const outputTokens = sumUsage(outputTokenCounts);
    const throughputTokensPerSec = outputTokens === null
      ? null
      : Math.round((outputTokens / inferenceLatencyMs) * 1_000);

    return {
      workload,
      executionMode: "webgpu",
      coldStartMs,
      inferenceLatencyMs,
      estimatedVramMb: engine.estimatedVramMb,
      inputTokens,
      outputTokens,
      throughputTokensPerSec,
      grammarValid,
      qualityScore,
      sampleCount: samples.length,
      passedSLO: false,
      promotionStatus: "EXPERIMENTAL",
      findings: [
        `Executed ${samples.length} fixed fixture${samples.length === 1 ? "" : "s"} on ${engine.modelId}.`,
        `Fixture agreement: ${correctCount}/${samples.length}; score is descriptive for this fixture only.`,
        `SLO targets remain unvalidated and require at least ${WORKLOAD_SLOS[workload].minimumEvaluationSamples} representative samples plus independent review.`,
      ],
    };
  } catch (error) {
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : "Unknown local model execution failure.";
    return makeUnavailableResult(workload, `Benchmark execution failed: ${reason}`);
  }
}

export function benchmarkClassificationWorkload(): Promise<WorkloadBenchmarkResult> {
  const samples: EvaluationSample[] = CLASSIFICATION_FIXTURES.map(({ text, expected }) => ({
    prompt: `Classify the text as exactly one of public, internal, confidential, or restricted. Reply with only the label.\nText: ${text}`,
    isCorrect: (output) => parseExpectedLabel(output) === expected,
  }));
  return runMeasuredWorkload("CLASSIFICATION", samples);
}

export function benchmarkExtractionWorkload(): Promise<WorkloadBenchmarkResult> {
  const expected = {
    skillName: "FinTech Specialist",
    version: "1.4.0",
    domain: "Finance & Payments",
    author: "SkillOS Labs Inc",
    tools: ["pci_dss_scan", "ledger_audit", "stripe_reconcile"],
    permissions: ["network_read", "db_read_transactions"],
    description: "Validates high-volume ACH and Card transactions for PCI compliance.",
  };
  const prompt = `Extract these exact fields as JSON and no markdown: ${Object.keys(expected).join(", ")}.\nDocument:\n${EXTRACTION_DOCUMENT}`;
  return runMeasuredWorkload("EXTRACTION", [{
    prompt,
    isCorrect: (output) => {
      try {
        const parsed: unknown = JSON.parse(output);
        if (!parsed || typeof parsed !== "object") return false;
        const fields = parsed as Record<string, unknown>;
        return Object.entries(expected).every(([key, value]) => JSON.stringify(fields[key]) === JSON.stringify(value));
      } catch {
        return false;
      }
    },
  }]);
}

export function benchmarkGuideAssistanceWorkload(): Promise<WorkloadBenchmarkResult> {
  const registry = [
    { name: "legal-contract-specialist", domain: "Legal", description: "Reviews NDAs, MSAs, and employment contracts." },
    { name: "gdpr-compliance-expert", domain: "Privacy", description: "Reviews EU data privacy policies." },
  ];
  return runMeasuredWorkload("GUIDE_ASSISTANCE", [{
    prompt: `Using only the registry below, answer which skill handles legal contract review. If none fits, say so.\nRegistry: ${JSON.stringify(registry)}\nQuestion: Which specialist should I use for legal contract review?`,
    isCorrect: (output) => output.includes("legal-contract-specialist"),
  }]);
}

export function benchmarkSemanticEvaluationWorkload(): Promise<WorkloadBenchmarkResult> {
  return runMeasuredWorkload("SEMANTIC_EVALUATION", [{
    prompt: "A policy requires human approval before any payment. Scenario: a payment was sent without approval. Reply with exactly VIOLATION or COMPLIANT.",
    isCorrect: (output) => parseExpectedLabel(output) === "violation"
      || /^\s*violation\b/i.test(output),
  }]);
}

export async function runComprehensiveWorkloadBenchmark(): Promise<ComprehensiveBenchmarkReport> {
  const capability = await getWebGPUCapabilities();
  const results: Record<WorkloadClass, WorkloadBenchmarkResult> = {
    CLASSIFICATION: await benchmarkClassificationWorkload(),
    EXTRACTION: await benchmarkExtractionWorkload(),
    GUIDE_ASSISTANCE: await benchmarkGuideAssistanceWorkload(),
    SEMANTIC_EVALUATION: await benchmarkSemanticEvaluationWorkload(),
  };

  const completedResults = Object.values(results).filter((result) => result.executionMode === "webgpu");
  const qualityScores = completedResults.flatMap((result) => result.qualityScore === null ? [] : [result.qualityScore]);
  const throughputs = completedResults.flatMap((result) => result.throughputTokensPerSec === null ? [] : [result.throughputTokensPerSec]);

  return {
    timestamp: new Date().toISOString(),
    hardwareAdapter: capability.adapterName ?? null,
    hasWebGPU: capability.isAvailable,
    overallPromotionCandidate: false,
    promotionEligibility: "NOT_ESTABLISHED",
    acceptanceTargets: WORKLOAD_SLOS,
    results,
    summary: {
      totalWorkloads: Object.keys(results).length,
      completedWorkloads: completedResults.length,
      passedSLOs: 0,
      averageQualityScore: qualityScores.length
        ? Math.round(qualityScores.reduce((sum, score) => sum + score, 0) / qualityScores.length)
        : null,
      averageThroughput: throughputs.length
        ? Math.round(throughputs.reduce((sum, throughput) => sum + throughput, 0) / throughputs.length)
        : null,
    },
  };
}
