import type { KnowledgeSource, KnowledgeSourceType } from "./types";
import { McpKnowledgeSource } from "./sources/mcp";
import { TavilyKnowledgeSource } from "./sources/tavily";
import { DatabaseKnowledgeSource } from "./sources/database";
import { ExternalApiKnowledgeSource } from "./sources/api";

export class KnowledgeSourceRegistry {
  private sources: Map<string, KnowledgeSource> = new Map();

  constructor() {
    this.registerDefaultSources();
  }

  private registerDefaultSources(): void {
    this.registerSource(new McpKnowledgeSource());
    this.registerSource(new TavilyKnowledgeSource());
    this.registerSource(new DatabaseKnowledgeSource());
    this.registerSource(new ExternalApiKnowledgeSource());
  }

  public registerSource(source: KnowledgeSource): void {
    this.sources.set(source.id, source);
  }

  public unregisterSource(sourceId: string): boolean {
    return this.sources.delete(sourceId);
  }

  public getSource(sourceId: string): KnowledgeSource | undefined {
    return this.sources.get(sourceId);
  }

  public listSources(): KnowledgeSource[] {
    return Array.from(this.sources.values());
  }

  public getActiveSources(typeFilter?: KnowledgeSourceType[]): KnowledgeSource[] {
    return Array.from(this.sources.values()).filter((src) => {
      if (!src.isEnabled()) return false;
      if (typeFilter && typeFilter.length > 0 && !typeFilter.includes(src.type)) return false;
      return true;
    });
  }
}

export const knowledgeSourceRegistry = new KnowledgeSourceRegistry();
