import type { KnowledgeItem, KnowledgeQueryOptions, KnowledgeSource } from "../types";

export class TavilyKnowledgeSource implements KnowledgeSource {
  public readonly id = "tavily-web";
  public readonly name = "Tavily Web Intelligence";
  public readonly type = "tavily";
  public readonly description = "Authoritative live web content, external documentation, and current events.";
  public readonly authorityScore = 85;

  isEnabled(): boolean {
    return Boolean(process.env.TAVILY_API_KEY);
  }

  async retrieve(query: string, options?: KnowledgeQueryOptions): Promise<KnowledgeItem[]> {
    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) {
      return [];
    }

    try {
      const response = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          query,
          max_results: options?.maxResults ?? 5,
          search_depth: "advanced",
          include_answer: false,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        return [];
      }

      const body = (await response.json()) as {
        results?: Array<{ title?: string; url?: string; content?: string; score?: number; published_date?: string }>;
      };

      const retrievedAt = new Date().toISOString();
      return (body.results ?? [])
        .filter((r) => Boolean(r.title && r.content && r.url))
        .map((r, idx) => ({
          id: `tavily-${idx}-${Date.now()}`,
          sourceId: this.id,
          sourceType: "tavily",
          title: r.title ?? "Web Result",
          content: r.content ?? "",
          url: r.url,
          authorityScore: Math.round(Math.max(40, Math.min(100, (r.score ?? 0.8) * 100))),
          publishedAt: r.published_date,
          retrievedAt,
        }));
    } catch {
      return [];
    }
  }
}
