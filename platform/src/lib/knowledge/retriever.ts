import type { KnowledgeItem, KnowledgeQueryOptions } from "./types";
import { KnowledgeSourceRegistry, knowledgeSourceRegistry } from "./source-registry";

export class KnowledgeRetriever {
  constructor(private registry: KnowledgeSourceRegistry = knowledgeSourceRegistry) {}

  /**
   * Concurrently retrieves knowledge items across all active authoritative sources.
   */
  public async retrieve(query: string, options?: KnowledgeQueryOptions): Promise<KnowledgeItem[]> {
    const sources = this.registry.getActiveSources(options?.requiredSourceTypes);
    if (sources.length === 0) return [];

    const results = await Promise.allSettled(
      sources.map((src) => src.retrieve(query, options))
    );

    const aggregated: KnowledgeItem[] = [];

    for (const res of results) {
      if (res.status === "fulfilled") {
        aggregated.push(...res.value);
      }
    }

    // Deduplicate by URL or exact title
    const seen = new Set<string>();
    const deduplicated: KnowledgeItem[] = [];

    for (const item of aggregated) {
      const key = item.url ? `url:${item.url}` : `title:${item.title.toLowerCase().trim()}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduplicated.push(item);
      }
    }

    // Sort by authority score descending
    deduplicated.sort((a, b) => b.authorityScore - a.authorityScore);

    const limit = options?.maxResults ?? 10;
    return deduplicated.slice(0, limit);
  }
}

export const knowledgeRetriever = new KnowledgeRetriever();
