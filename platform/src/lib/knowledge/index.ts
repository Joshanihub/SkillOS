import type {
  EvidenceState,
  KnowledgeItem,
  KnowledgeQueryOptions,
  KnowledgeRetrievalResult,
  TaggedEvidence,
} from "./types";
import { KnowledgeSourceRegistry, knowledgeSourceRegistry } from "./source-registry";
import { KnowledgeRetriever, knowledgeRetriever } from "./retriever";
import { KnowledgeVerifier, knowledgeVerifier } from "./verifier";
import { EvidenceStateTagger, evidenceStateTagger } from "./tagger";

export * from "./types";
export * from "./source-registry";
export * from "./retriever";
export * from "./verifier";
export * from "./tagger";
export * from "./sources/mcp";
export * from "./sources/tavily";
export * from "./sources/database";
export * from "./sources/api";
export * from "./sources/persisted";
export * from "./persist";



export class KnowledgeLayer {
  constructor(
    public readonly registry: KnowledgeSourceRegistry = knowledgeSourceRegistry,
    public readonly retriever: KnowledgeRetriever = knowledgeRetriever,
    public readonly verifier: KnowledgeVerifier = knowledgeVerifier,
    public readonly tagger: EvidenceStateTagger = evidenceStateTagger
  ) {}

  /**
   * Retrieves authoritative evidence across active sources and tags all claims with their empirical state.
   */
  public async retrieveAndTag(
    query: string,
    claims: string[] = [],
    options?: KnowledgeQueryOptions
  ): Promise<KnowledgeRetrievalResult> {
    const items = await this.retriever.retrieve(query, options);
    const taggedClaims = this.tagger.tagClaims(claims, items);

    // Determine primary state of the overall retrieval
    let primaryState: EvidenceState = "UNKNOWN";
    if (taggedClaims.some((t) => t.state === "VERIFIED")) {
      primaryState = "VERIFIED";
    } else if (taggedClaims.some((t) => t.state === "RETRIEVED")) {
      primaryState = "RETRIEVED";
    } else if (taggedClaims.some((t) => t.state === "INFERRED")) {
      primaryState = "INFERRED";
    } else if (taggedClaims.some((t) => t.state === "KNOWN")) {
      primaryState = "KNOWN";
    } else if (items.length > 0) {
      primaryState = "RETRIEVED";
    }

    const overallAuthorityScore =
      items.length > 0
        ? Math.round(items.reduce((sum, i) => sum + i.authorityScore, 0) / items.length)
        : 0;

    return {
      query,
      items,
      taggedClaims,
      primaryState,
      overallAuthorityScore,
      retrievedAt: new Date().toISOString(),
    };
  }
}

export const knowledgeLayer = new KnowledgeLayer();
