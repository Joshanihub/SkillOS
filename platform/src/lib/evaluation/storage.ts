import type { EvaluationRun } from "./types";

export interface IEvaluationStorage {
  saveRun(run: EvaluationRun): Promise<void>;
  getRun(runId: string): Promise<EvaluationRun | null>;
  listRunsForSkill(skillId: string): Promise<EvaluationRun[]>;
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

export const defaultEvaluationStorage = new InMemoryEvaluationStorage();
