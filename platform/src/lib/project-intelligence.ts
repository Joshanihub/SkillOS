export interface ProjectIntelligenceMemorySource {
  id: string;
  title: string;
  category: string;
  content: string;
  timestamp: Date;
}

export interface ProjectIntelligenceDecisionSource {
  id: string;
  type: string;
  context: string;
  aiRecommendation: string | null;
  aiConfidence: string | null;
  humanDecision: string;
  alignedWithAi: boolean | null;
  outcomeRecordedAt: Date | null;
  outcomeAiWasCorrect: boolean | null;
  outcomeHumanWasCorrect: boolean | null;
  createdAt: Date;
}

export interface ProjectIntelligenceSnapshotInput {
  generatedAt: Date;
  memories: ProjectIntelligenceMemorySource[];
  decisions: ProjectIntelligenceDecisionSource[];
}

export interface ProjectIntelligenceSourceReference {
  type: "memory_record" | "decision_record";
  id: string;
  recordedAt: string;
}

export interface ProjectIntelligenceSnapshot {
  content: string;
  sources: ProjectIntelligenceSourceReference[];
}

const MAX_MEMORY_EXCERPT_LENGTH = 1_200;

/**
 * Produces a deterministic PID snapshot from persisted memory and decision records.
 * Failure mode: absent source records are represented as absent; no project facts, outcomes, or external synchronization are inferred.
 */
export function buildProjectIntelligenceSnapshot(input: ProjectIntelligenceSnapshotInput): ProjectIntelligenceSnapshot {
  const sources: ProjectIntelligenceSourceReference[] = [
    ...input.memories.map((memory) => ({
      type: "memory_record" as const,
      id: memory.id,
      recordedAt: memory.timestamp.toISOString(),
    })),
    ...input.decisions.map((decision) => ({
      type: "decision_record" as const,
      id: decision.id,
      recordedAt: decision.createdAt.toISOString(),
    })),
  ];

  const lines = [
    "# SkillOS Labs Inc Project Intelligence Document",
    "",
    `Generated: ${input.generatedAt.toISOString()}`,
    "Source state: recorded platform memory and decision records only.",
    "External project-knowledge synchronization: PROVIDER_NOT_CONFIGURED.",
    "",
    "## Recorded Memory",
    "",
  ];

  if (input.memories.length === 0) {
    lines.push("No accessible platform memory records were available when this snapshot was generated.");
  } else {
    for (const memory of input.memories) {
      lines.push(`### [${memory.category.toUpperCase()}] ${memory.title}`);
      lines.push(`Recorded: ${memory.timestamp.toISOString()}`);
      lines.push(truncateForSnapshot(memory.content));
      lines.push("");
    }
  }

  lines.push("## Recorded Decisions", "");
  if (input.decisions.length === 0) {
    lines.push("No consequential decisions were available for this snapshot.");
  } else {
    for (const decision of input.decisions) {
      lines.push(`### ${decision.type}`);
      lines.push(`Recorded: ${decision.createdAt.toISOString()}`);
      const aiRecord = decision.aiRecommendation
        ? `AI: ${decision.aiRecommendation} (${decision.aiConfidence ?? "confidence not recorded"}) · ${decision.alignedWithAi ? "aligned" : "human decision differed"}`
        : "No AI recommendation was recorded; no comparison was made";
      lines.push(`${aiRecord} · Human: ${decision.humanDecision}.`);
      lines.push(`Context: ${truncateForSnapshot(decision.context)}`);
      lines.push(`Outcome: ${formatOutcome(decision)}`);
      lines.push("");
    }
  }

  lines.push("## Resume Protocol", "", "1. Read this snapshot before making a new consequential change.", "2. Verify cited source records in the platform before relying on them.", "3. Record new decisions and refresh the snapshot when a session ends.", "");
  return { content: lines.join("\n"), sources };
}

/**
 * Converts an immutable source reference list to safe persisted JSON metadata.
 * Failure mode: only identifiers and timestamps are retained, avoiding a second copy of sensitive source content.
 */
export function serializeProjectIntelligenceSources(sources: ProjectIntelligenceSourceReference[]): string {
  return JSON.stringify(sources);
}

function truncateForSnapshot(value: string): string {
  const normalized = value.trim();
  return normalized.length <= MAX_MEMORY_EXCERPT_LENGTH
    ? normalized
    : `${normalized.slice(0, MAX_MEMORY_EXCERPT_LENGTH)}\n\n[TRUNCATED — read the source record for complete content.]`;
}

function formatOutcome(decision: ProjectIntelligenceDecisionSource): string {
  if (!decision.outcomeRecordedAt) return "PENDING_OUTCOME.";
  if (decision.outcomeAiWasCorrect === null || decision.outcomeHumanWasCorrect === null) return "INCONCLUSIVE — correctness was not recorded.";
  if (decision.outcomeAiWasCorrect && decision.outcomeHumanWasCorrect) return "Both AI and human decision recorded as correct.";
  if (!decision.outcomeAiWasCorrect && !decision.outcomeHumanWasCorrect) return "Both AI and human decision recorded as incorrect.";
  if (decision.outcomeAiWasCorrect) return "AI recommendation recorded as correct; human decision recorded as incorrect.";
  return "AI recommendation recorded as incorrect; human decision recorded as correct.";
}
