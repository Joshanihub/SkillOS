/**
 * Multidimensional Promotion Gate Engine (Decision Revisit Implementation)
 *
 * Implements the 8-dimension SLO promotion gate defined in:
 * - docs/INFERENCE_PORTABILITY_AND_EXECUTION_AUTONOMY.md (Section 4)
 * - docs/SKILLOS_PROJECT_WIDE_AUDIT_REPORT.md (Section 6)
 *
 * Decides whether a given workload should execute in:
 * - EXPERIMENTAL: Not yet suitable for reliable on-device execution
 * - OPTIONAL: Client may opt-in to on-device WebGPU execution
 * - DEFAULT_LOCAL: Workload graduated to default local zero-egress execution
 */

import { sha256 } from '@/lib/agent-passport/crypto';

export type PromotionStage = 'EXPERIMENTAL' | 'OPTIONAL' | 'DEFAULT_LOCAL';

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
  measured: number | boolean;
  threshold: number | boolean;
  passed: boolean;
  unit: string;
}

export interface PromotionVerdict {
  workloadName: string;
  evaluatedAt: string;
  stage: PromotionStage;
  allSLOsMet: boolean;
  score: number; // 0.0 - 1.0
  dimensions: DimensionEvaluation[];
  verdictReceiptHash: string;
}

export const WORKLOAD_SLO_THRESHOLDS = {
  minMemoryMb: 4096,
  maxColdStartLatencyMs: 3500,
  minThroughputTokensPerSec: 18,
  maxThermalRisePct: 25,
  minStructuredOutputSuccessPct: 100,
  minTaskQualityParityPct: 92,
  maxInferenceFailureRatePct: 0.5,
};

export async function evaluateWorkloadPromotion(
  telemetry: DeviceWorkloadTelemetry
): Promise<PromotionVerdict> {
  const dims: DimensionEvaluation[] = [
    {
      dimension: 'Hardware Presence',
      measured: telemetry.hasHardwareAcceleration,
      threshold: true,
      passed: telemetry.hasHardwareAcceleration === true,
      unit: 'boolean',
    },
    {
      dimension: 'Usable Memory',
      measured: telemetry.availableMemoryMb,
      threshold: WORKLOAD_SLO_THRESHOLDS.minMemoryMb,
      passed: telemetry.availableMemoryMb >= WORKLOAD_SLO_THRESHOLDS.minMemoryMb,
      unit: 'MB',
    },
    {
      dimension: 'Cold-Start Latency',
      measured: telemetry.coldStartLatencyMs,
      threshold: WORKLOAD_SLO_THRESHOLDS.maxColdStartLatencyMs,
      passed: telemetry.coldStartLatencyMs <= WORKLOAD_SLO_THRESHOLDS.maxColdStartLatencyMs,
      unit: 'ms',
    },
    {
      dimension: 'Sustained Throughput',
      measured: telemetry.sustainedThroughputTokensPerSec,
      threshold: WORKLOAD_SLO_THRESHOLDS.minThroughputTokensPerSec,
      passed: telemetry.sustainedThroughputTokensPerSec >= WORKLOAD_SLO_THRESHOLDS.minThroughputTokensPerSec,
      unit: 'tokens/sec',
    },
    {
      dimension: 'Thermal Stability',
      measured: telemetry.thermalStabilityRisePct,
      threshold: WORKLOAD_SLO_THRESHOLDS.maxThermalRisePct,
      passed: telemetry.thermalStabilityRisePct <= WORKLOAD_SLO_THRESHOLDS.maxThermalRisePct,
      unit: '% rise',
    },
    {
      dimension: 'Structured Output',
      measured: telemetry.structuredOutputSuccessPct,
      threshold: WORKLOAD_SLO_THRESHOLDS.minStructuredOutputSuccessPct,
      passed: telemetry.structuredOutputSuccessPct >= WORKLOAD_SLO_THRESHOLDS.minStructuredOutputSuccessPct,
      unit: '% success',
    },
    {
      dimension: 'Task Quality Parity',
      measured: telemetry.taskQualityParityPct,
      threshold: WORKLOAD_SLO_THRESHOLDS.minTaskQualityParityPct,
      passed: telemetry.taskQualityParityPct >= WORKLOAD_SLO_THRESHOLDS.minTaskQualityParityPct,
      unit: '% parity',
    },
    {
      dimension: 'Inference Failure Rate',
      measured: telemetry.inferenceFailureRatePct,
      threshold: WORKLOAD_SLO_THRESHOLDS.maxInferenceFailureRatePct,
      passed: telemetry.inferenceFailureRatePct <= WORKLOAD_SLO_THRESHOLDS.maxInferenceFailureRatePct,
      unit: '% failure',
    },
  ];

  const passedCount = dims.filter((d) => d.passed).length;
  const score = passedCount / dims.length;
  const allSLOsMet = passedCount === dims.length;

  let stage: PromotionStage = 'EXPERIMENTAL';
  if (allSLOsMet) {
    stage = 'DEFAULT_LOCAL';
  } else if (score >= 0.75 && dims[0].passed && dims[5].passed) {
    // Hardware acceleration and structured output are mandatory for OPTIONAL
    stage = 'OPTIONAL';
  }

  const evaluatedAt = new Date().toISOString();
  const rawReceipt = `${telemetry.workloadName}:${stage}:${score.toFixed(2)}:${evaluatedAt}`;
  const verdictReceiptHash = await sha256(rawReceipt);

  return {
    workloadName: telemetry.workloadName,
    evaluatedAt,
    stage,
    allSLOsMet,
    score,
    dimensions: dims,
    verdictReceiptHash,
  };
}
