/** "cited" means linked to a retrieved source excerpt, not independently fact-checked. */
export type ClaimStatus = "cited" | "inferred" | "uncited";

export interface EvidenceRecord {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  retrievedAt: string;
  score: number;
}

export interface GroundedClaim {
  content: string;
  status: ClaimStatus;
  evidenceIndexes: number[];
}

export interface GroundedAnswer {
  status: "evidence_retrieved" | "inconclusive";
  question: string;
  industry?: string;
  what: string;
  why: string;
  when: string;
  how: string;
  evidence: EvidenceRecord[];
  claims: GroundedClaim[];
  /** Evidence records that support each displayed answer section. */
  sectionEvidence: Record<"what" | "why" | "when" | "how", number[]>;
  limitations: string[];
  requiresCaution: boolean;
  createdAt: string;
}

export interface ResearchProvider {
  search(query: string, options?: { maxResults?: number }): Promise<EvidenceRecord[]>;
}

export interface AnswerModelProvider {
  synthesize(input: { question: string; industry?: string; evidence: EvidenceRecord[] }): Promise<Pick<GroundedAnswer, "what" | "why" | "when" | "how">>;
}

export interface WorkflowStep {
  kind: "research" | "skill" | "approval" | "slack_delivery";
  label: string;
  config?: Record<string, string>;
}

export interface WorkflowArtifact {
  kind: "grounded_answer" | "slack_draft" | "delivery_receipt" | "skill_output";
  content: string;
  createdAt: string;
}

export interface ExecutorResult {
  status: "succeeded" | "failed" | "skipped" | "cancelled";
  artifacts: WorkflowArtifact[];
  error?: string;
}
