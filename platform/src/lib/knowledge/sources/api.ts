import type { KnowledgeItem, KnowledgeQueryOptions, KnowledgeSource } from "../types";

export interface ApiEndpointConfig {
  id: string;
  name: string;
  endpointUrl: string;
  authorityScore?: number;
  headers?: Record<string, string>;
}

export class ExternalApiKnowledgeSource implements KnowledgeSource {
  public readonly id: string;
  public readonly name: string;
  public readonly type = "api";
  public readonly description: string;
  public readonly authorityScore: number;
  private endpointUrl: string;
  private headers: Record<string, string>;

  constructor(config?: Partial<ApiEndpointConfig>) {
    this.id = config?.id ?? "external-api-default";
    this.name = config?.name ?? "Authoritative External REST API";
    this.description = "Direct REST query provider for authoritative external knowledge services.";
    this.authorityScore = config?.authorityScore ?? 90;
    this.endpointUrl = config?.endpointUrl ?? "";
    this.headers = config?.headers ?? {};
  }

  isEnabled(): boolean {
    return Boolean(this.endpointUrl);
  }

  async retrieve(query: string, options?: KnowledgeQueryOptions): Promise<KnowledgeItem[]> {
    if (!this.endpointUrl) return [];

    try {
      const url = new URL(this.endpointUrl);
      url.searchParams.set("q", query);
      if (options?.maxResults) url.searchParams.set("limit", String(options.maxResults));

      const res = await fetch(url.toString(), {
        headers: this.headers,
        signal: AbortSignal.timeout(8_000),
      });

      if (!res.ok) return [];

      const data = await res.json();
      const retrievedAt = new Date().toISOString();

      const items: Array<{ title?: string; text?: string; content?: string; url?: string }> = Array.isArray(data)
        ? data
        : Array.isArray(data.items)
        ? data.items
        : [data];

      return items.slice(0, options?.maxResults ?? 5).map((item, idx) => ({
        id: `${this.id}-${idx}`,
        sourceId: this.id,
        sourceType: "api",
        title: item.title ?? `API Response Item ${idx + 1}`,
        content: item.text ?? item.content ?? JSON.stringify(item),
        url: item.url,
        authorityScore: this.authorityScore,
        retrievedAt,
      }));
    } catch {
      return [];
    }
  }
}
