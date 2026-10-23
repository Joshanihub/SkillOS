/**
 * Promotion gate declaration report.
 * This module receives client-submitted telemetry, which is not authoritative
 * evidence. It preserves targets and submitted measurements for review, but
 * cannot promote a workload without a trusted measurement pipeline.
 */

import { sha256 } from "@/lib/agent-passport/crypto";

export type PromotionStage = "EXPERIMENTAL" | "OPTIONAL" | "DEFAULT_LOCAL";

export interface DeviceWorkloadTelemetry {
  workloadName: string;
  hasHardwareAcceleration: boolean;
  availableMemoryMb: number;
  coldStartLatencyMs: number;
  sustainedThroughputTokensPerSec: number;
  thermalStabilityRisePct: number;
  structuredOutputSuccessPct: number;
  taskQualityParityPct: number;
  inferenceFailureRatePct: number;
}

export interface DimensionEvaluation {
  dimension: string;
  submittedValue: number | boolean;
  target: number | boolean;
  status: "UNVERIFIED";
  unit: string;
}

export interface PromotionVerdict {
  workloadName: string;
  evaluatedAt: string;
  stage: "EXPERIMENTAL";
  allSLOsMet: false;
  score: null;
  evidenceStatus: "UNVERIFIED_CLIENT_SUBMITTED";
  dimensions: DimensionEvaluation[];
  telemetryDigest: string;
  digestMeaning: string;
}

export const WORKLOAD_SLO_THRESHOLDS = {
  minMemoryMb: 4_096,
  maxColdStartLatencyMs: 3_500,
  minThroughputTokensPerSec: 18,
  maxThermalRisePct: 25,
  minStructuredOutputSuccessPct: 100,
  minTaskQualityParityPct: 92,
  maxInferenceFailureRatePct: 0.5,
  status: "UNVALIDATED_TARGETS",
} as const;

export async function evaluateWorkloadPromotion(
  telemetry: DeviceWorkloadTelemetry,
): Promise<PromotionVerdict> {
  if (typeof telemetry.workloadName !== "string" || !telemetry.workloadName.trim()) {
    throw new TypeError("workloadName must be a non-empty string.");
  }

  const dimensions: DimensionEvaluation[] = [
    { dimension: "Hardware Presence", submittedValue: telemetry.hasHardwareAcceleration, target: true, status: "UNVERIFIED", unit: "boolean" },
    { dimension: "Usable Memory", submittedValue: telemetry.availableMemoryMb, target: WORKLOAD_SLO_THRESHOLDS.minMemoryMb, status: "UNVERIFIED", unit: "MB" },
    { dimension: "Cold-Start Latency", submittedValue: telemetry.coldStartLatencyMs, target: WORKLOAD_SLO_THRESHOLDS.maxColdStartLatencyMs, status: "UNVERIFIED", unit: "ms" },
    { dimension: "Sustained Throughput", submittedValue: telemetry.sustainedThroughputTokensPerSec, target: WORKLOAD_SLO_THRESHOLDS.minThroughputTokensPerSec, status: "UNVERIFIED", unit: "tokens/sec" },
    { dimension: "Thermal Stability", submittedValue: telemetry.thermalStabilityRisePct, target: WORKLOAD_SLO_THRESHOLDS.maxThermalRisePct, status: "UNVERIFIED", unit: "% rise" },
    { dimension: "Structured Output", submittedValue: telemetry.structuredOutputSuccessPct, target: WORKLOAD_SLO_THRESHOLDS.minStructuredOutputSuccessPct, status: "UNVERIFIED", unit: "% success" },
    { dimension: "Task Quality Parity", submittedValue: telemetry.taskQualityParityPct, target: WORKLOAD_SLO_THRESHOLDS.minTaskQualityParityPct, status: "UNVERIFIED", unit: "% parity" },
    { dimension: "Inference Failure Rate", submittedValue: telemetry.inferenceFailureRatePct, target: WORKLOAD_SLO_THRESHOLDS.maxInferenceFailureRatePct, status: "UNVERIFIED", unit: "% failure" },
  ];

  const evaluatedAt = new Date().toISOString();
  const telemetryDigest = await sha256(JSON.stringify({ telemetry, evaluatedAt }));

  return {
    workloadName: telemetry.workloadName,
    evaluatedAt,
    stage: "EXPERIMENTAL",
    allSLOsMet: false,
    score: null,
    evidenceStatus: "UNVERIFIED_CLIENT_SUBMITTED",
    dimensions,
    telemetryDigest,
    digestMeaning: "SHA-256 digest of submitted telemetry and timestamp; it is not measurement verification or a signature.",
  };
}
