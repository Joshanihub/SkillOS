import "server-only";

import type { EvidenceRecord, ResearchProvider } from "./grounded-types";

type TavilyResponse = {
  results?: Array<{ title?: string; url?: string; content?: string; score?: number; published_date?: string }>;
};

const MAX_TAVILY_RESPONSE_BYTES = 512 * 1024;

function isSafeEvidenceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:")
      && !url.username
      && !url.password
      && url.href.length <= 2_048;
  } catch {
    return false;
  }
}

async function readTavilyResponse(response: Response): Promise<TavilyResponse> {
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_TAVILY_RESPONSE_BYTES) {
    throw new Error("The research provider response exceeded the configured size limit.");
  }
  if (!response.body) throw new Error("The research provider returned an empty response.");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      byteLength += chunk.value.byteLength;
      if (byteLength > MAX_TAVILY_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("The research provider response exceeded the configured size limit.");
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }

  const responseBytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    responseBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(responseBytes)) as TavilyResponse;
  } catch {
    throw new Error("The research provider returned invalid JSON.");
  }
}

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
    const body = await readTavilyResponse(response);
    const retrievedAt = new Date().toISOString();
    return (body.results ?? [])
      .filter((result): result is Required<Pick<NonNullable<TavilyResponse["results"]>[number], "title" | "url" | "content">> & { score?: number; published_date?: string } => Boolean(result.title && result.url && result.content && isSafeEvidenceUrl(result.url)))
      .map((result) => ({
        title: result.title.slice(0, 300),
        url: result.url,
        snippet: result.content.slice(0, 2_000),
        score: Math.round(Math.max(0, Math.min(1, Number.isFinite(result.score) ? result.score! : 0)) * 100),
        publishedAt: result.published_date && Number.isFinite(Date.parse(result.published_date))
          ? new Date(result.published_date).toISOString()
          : undefined,
        retrievedAt,
      }));
  }
}
