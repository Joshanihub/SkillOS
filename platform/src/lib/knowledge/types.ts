export type EvidenceState = "KNOWN" | "RETRIEVED" | "VERIFIED" | "INFERRED" | "UNKNOWN";

export type KnowledgeSourceType = "mcp" | "tavily" | "database" | "api" | "internal_doc" | "feed";


export interface KnowledgeQueryOptions {
  maxResults?: number;
  minAuthorityScore?: number;
  requiredSourceTypes?: KnowledgeSourceType[];
  filterMetadata?: Record<string, unknown>;
}

export interface KnowledgeItem {
  id: string;
  sourceId: string;
  sourceType: KnowledgeSourceType;
  title: string;
  content: string;
  url?: string;
  authorityScore: number; // 0 to 100
  publishedAt?: string;
  retrievedAt: string;
  metadata?: Record<string, unknown>;
}

export interface KnowledgeSource {
  id: string;
  name: string;
  type: KnowledgeSourceType;
  description: string;
  authorityScore: number; // 0 to 100
  isEnabled(): boolean;
  retrieve(query: string, options?: KnowledgeQueryOptions): Promise<KnowledgeItem[]>;
}

export interface TaggedEvidence {
  claimText: string;
  state: EvidenceState;
  confidence: number; // 0 to 100
  primarySource?: KnowledgeItem;
  verificationSource?: KnowledgeItem;
  rationale: string;
}

export interface KnowledgeRetrievalResult {
  query: string;
  items: KnowledgeItem[];
  taggedClaims: TaggedEvidence[];
  primaryState: EvidenceState;
  overallAuthorityScore: number;
  retrievedAt: string;
}
