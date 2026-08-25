import "server-only";

import type { EvidenceRecord, ResearchProvider } from "./grounded-types";

type TavilyResponse = {
  results?: Array<{ title?: string; url?: string; content?: string; score?: number; published_date?: string }>;
};

export class TavilyResearchProvider implements ResearchProvider {
  async search(query: string, options: { maxResults?: number } = {}): Promise<EvidenceRecord[]> {
    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) {
      throw new Error(
        "TAVILY_API_KEY is not configured. Answer Studio requires a research provider to retrieve evidence. " +
        "Configure the TAVILY_API_KEY environment variable to enable evidence-backed answers."
      );
    }

    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ query, max_results: options.maxResults ?? 6, search_depth: "advanced", include_answer: false }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("The research provider could not retrieve evidence.");
    const body = await response.json() as TavilyResponse;
    const retrievedAt = new Date().toISOString();
    return (body.results ?? [])
      .filter((result): result is Required<Pick<NonNullable<TavilyResponse["results"]>[number], "title" | "url" | "content">> & { score?: number; published_date?: string } => Boolean(result.title && result.url && result.content))
      .map((result) => ({ title: result.title, url: result.url, snippet: result.content, score: Math.round((result.score ?? 0.5) * 100), publishedAt: result.published_date, retrievedAt }));
  }
}
