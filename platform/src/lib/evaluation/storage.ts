import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { EvaluationRun, EvaluationTrial, TrialVerdict } from "./types";

export interface IEvaluationStorage {
  saveRun(run: EvaluationRun): Promise<void>;
  getRun(runId: string): Promise<EvaluationRun | null>;
  listRunsForSkill(skillId: string): Promise<EvaluationRun[]>;
}

/** Raised when a completed evaluation cannot be turned into durable evidence. */
export class EvaluationEvidenceStorageError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = "EvaluationEvidenceStorageError";
  }
}

type PersistedTrialEvidence = Omit<EvaluationTrial, "configuration" | "toolCalls" | "output" | "error"> & {
  configurationSha256: string;
  toolCallsSha256: string;
  outputSha256: string;
  errorSha256?: string;
};

type PersistedVerdictEvidence = Omit<TrialVerdict, "rationale"> & {
  rationaleSha256: string;
};

type EvaluationEvidenceReceipt = Omit<EvaluationRun, "trials" | "verdicts"> & {
  schemaVersion: 1;
  trials: PersistedTrialEvidence[];
  verdicts: PersistedVerdictEvidence[];
};

function canonicalJson(serializableValue: unknown): string {
  const normalize = (candidate: unknown): unknown => {
    if (candidate === null || typeof candidate === "boolean" || typeof candidate === "string") return candidate;
    if (typeof candidate === "number") return Number.isFinite(candidate) ? candidate : String(candidate);
    if (Array.isArray(candidate)) return candidate.map(normalize);
    if (typeof candidate === "object") {
      const record = candidate as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(record)
          .sort()
          .filter((key) => record[key] !== undefined)
          .map((key) => [key, normalize(record[key])]),
      );
    }
    return String(candidate);
  };

  return JSON.stringify(normalize(serializableValue));
}

export function sha256Evidence(serializableValue: unknown): string {
  return createHash("sha256").update(canonicalJson(serializableValue)).digest("hex");
}

/**
 * Converts an evaluation into an auditable receipt without retaining raw
 * prompts, model output, tool parameters, provider error text, or rationale.
 *
 * Failure mode: throws only if the supplied run cannot be serialized.
 */
export function createEvaluationEvidenceReceipt(run: EvaluationRun): EvaluationEvidenceReceipt {
  return {
    schemaVersion: 1,
    id: run.id,
    skillId: run.skillId,
    skillVersion: run.skillVersion,
    status: run.status,
    finalVerdict: run.finalVerdict,
    passToTheK: run.passToTheK,
    passAtK: run.passAtK,
    kValue: run.kValue,
    totalCases: run.totalCases,
    casesPassingAllK: run.casesPassingAllK,
    casesPassingAtLeastOne: run.casesPassingAtLeastOne,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    interruptedAt: run.interruptedAt,
    interruptReason: run.interruptReason ? "Evidence retention does not include interruption text." : undefined,
    trials: run.trials.map((trial) => ({
      id: trial.id,
      caseId: trial.caseId,
      skillVersion: trial.skillVersion,
      model: trial.model,
      durationMs: trial.durationMs,
      tokensUsed: trial.tokensUsed,
      timestamp: trial.timestamp,
      configurationSha256: sha256Evidence(trial.configuration),
      toolCallsSha256: sha256Evidence(trial.toolCalls),
      outputSha256: sha256Evidence(trial.output),
      ...(trial.error ? { errorSha256: sha256Evidence(trial.error) } : {}),
    })),
    verdicts: run.verdicts.map((verdict) => ({
      trialId: verdict.trialId,
      caseId: verdict.caseId,
      verdict: verdict.verdict,
      score: verdict.score,
      graderType: verdict.graderType,
      graderModel: verdict.graderModel,
      evaluatedAt: verdict.evaluatedAt,
      rationaleSha256: sha256Evidence(verdict.rationale),
    })),
  };
}

function receiptToEvaluationRun(receipt: EvaluationEvidenceReceipt): EvaluationRun {
  return {
    id: receipt.id,
    skillId: receipt.skillId,
    skillVersion: receipt.skillVersion,
    status: receipt.status,
    finalVerdict: receipt.finalVerdict,
    passToTheK: receipt.passToTheK,
    passAtK: receipt.passAtK,
    kValue: receipt.kValue,
    totalCases: receipt.totalCases,
    casesPassingAllK: receipt.casesPassingAllK,
    casesPassingAtLeastOne: receipt.casesPassingAtLeastOne,
    startedAt: receipt.startedAt,
    completedAt: receipt.completedAt,
    interruptedAt: receipt.interruptedAt,
    interruptReason: receipt.interruptReason,
    trials: receipt.trials.map((trial) => ({
      id: trial.id,
      caseId: trial.caseId,
      skillVersion: trial.skillVersion,
      model: trial.model,
      configuration: { evidenceSha256: trial.configurationSha256 },
      toolCalls: [{ evidenceSha256: trial.toolCallsSha256 }],
      output: `[REDACTED; SHA-256 ${trial.outputSha256}]`,
      durationMs: trial.durationMs,
      tokensUsed: trial.tokensUsed,
      ...(trial.errorSha256 ? { error: `[REDACTED; SHA-256 ${trial.errorSha256}]` } : {}),
      timestamp: trial.timestamp,
    })),
    verdicts: receipt.verdicts.map((verdict) => ({
      trialId: verdict.trialId,
      caseId: verdict.caseId,
      verdict: verdict.verdict,
      score: verdict.score,
      rationale: `[REDACTED; SHA-256 ${verdict.rationaleSha256}]`,
      graderType: verdict.graderType,
      graderModel: verdict.graderModel,
      evaluatedAt: verdict.evaluatedAt,
    })),
  };
}

function parseReceipt(evidencePayload: string): EvaluationEvidenceReceipt {
  const receipt = JSON.parse(evidencePayload) as EvaluationEvidenceReceipt;
  if (receipt.schemaVersion !== 1 || !receipt.id || !Array.isArray(receipt.trials) || !Array.isArray(receipt.verdicts)) {
    throw new EvaluationEvidenceStorageError("Stored evaluation evidence has an unsupported or invalid schema.");
  }
  return receipt;
}

/**
 * PostgreSQL-backed evaluation evidence store. Its corresponding migration uses
 * a trigger to make inserted rows append-only at the database boundary.
 */
export class PrismaEvaluationStorage implements IEvaluationStorage {
  async saveRun(run: EvaluationRun): Promise<void> {
    const receipt = createEvaluationEvidenceReceipt(run);
    const evidencePayload = canonicalJson(receipt);
    const evidenceSha256 = sha256Evidence(receipt);

    try {
      await prisma.evaluationRunRecord.create({
        data: {
          id: run.id,
          skillId: run.skillId,
          skillVersion: run.skillVersion,
          status: run.status,
          finalVerdict: run.finalVerdict,
          passToTheK: run.passToTheK,
          passAtK: run.passAtK,
          kValue: run.kValue,
          totalCases: run.totalCases,
          casesPassingAllK: run.casesPassingAllK,
          casesPassingAtLeastOne: run.casesPassingAtLeastOne,
          evidencePayload,
          evidenceSha256,
          startedAt: new Date(run.startedAt),
          completedAt: run.completedAt ? new Date(run.completedAt) : null,
          interruptedAt: run.interruptedAt ? new Date(run.interruptedAt) : null,
        },
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new EvaluationEvidenceStorageError(`Evaluation evidence already exists for run '${run.id}'.`, error);
      }
      throw new EvaluationEvidenceStorageError("Evaluation completed but its durable evidence receipt could not be recorded.", error);
    }
  }

  async getRun(runId: string): Promise<EvaluationRun | null> {
    try {
      const record = await prisma.evaluationRunRecord.findUnique({
        where: { id: runId },
        select: { evidencePayload: true, evidenceSha256: true },
      });
      if (!record) return null;
      const receipt = parseReceipt(record.evidencePayload);
      if (sha256Evidence(receipt) !== record.evidenceSha256) {
        throw new EvaluationEvidenceStorageError(`Evaluation evidence integrity check failed for run '${runId}'.`);
      }
      return receiptToEvaluationRun(receipt);
    } catch (error: unknown) {
      if (error instanceof EvaluationEvidenceStorageError) throw error;
      throw new EvaluationEvidenceStorageError("Evaluation evidence could not be read from durable storage.", error);
    }
  }

  async listRunsForSkill(skillId: string): Promise<EvaluationRun[]> {
    try {
      const records = await prisma.evaluationRunRecord.findMany({
        where: skillId === "all" ? undefined : { skillId },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { evidencePayload: true, evidenceSha256: true, id: true },
      });
      return records.map((record) => {
        const receipt = parseReceipt(record.evidencePayload);
        if (sha256Evidence(receipt) !== record.evidenceSha256) {
          throw new EvaluationEvidenceStorageError(`Evaluation evidence integrity check failed for run '${record.id}'.`);
        }
        return receiptToEvaluationRun(receipt);
      });
    } catch (error: unknown) {
      if (error instanceof EvaluationEvidenceStorageError) throw error;
      throw new EvaluationEvidenceStorageError("Evaluation evidence could not be listed from durable storage.", error);
    }
  }
}

export class InMemoryEvaluationStorage implements IEvaluationStorage {
  private runs = new Map<string, EvaluationRun>();

  async saveRun(run: EvaluationRun): Promise<void> {
    // Immutable copy
    this.runs.set(run.id, JSON.parse(JSON.stringify(run)));
  }

  async getRun(runId: string): Promise<EvaluationRun | null> {
    const run = this.runs.get(runId);
    return run ? JSON.parse(JSON.stringify(run)) : null;
  }

  async listRunsForSkill(skillId: string): Promise<EvaluationRun[]> {
    return [...this.runs.values()]
      .filter((r) => skillId === "all" || r.skillId === skillId)
      .map((r) => JSON.parse(JSON.stringify(r)));
  }
}

export const defaultEvaluationStorage = new PrismaEvaluationStorage();
