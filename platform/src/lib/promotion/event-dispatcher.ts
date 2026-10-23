import type { DispatchTarget, PromotionDispatchResult, SkillPromotionEvent } from "./types";
import fs from "node:fs/promises";
import path from "node:path";
import { parseMarkdownFrontmatter, stringifyMarkdownFrontmatter } from "../markdown-frontmatter";

export interface TargetHandler {
  dispatch(event: SkillPromotionEvent): Promise<{ success: boolean; message?: string }>;
}

/**
 * Filesystem Target Handler: Safely updates YAML frontmatter in registry markdown file.
 */
export class FilesystemTargetHandler implements TargetHandler {
  constructor(private registryPath?: string) {}

  async dispatch(event: SkillPromotionEvent): Promise<{ success: boolean; message?: string }> {
    try {
      const root = this.registryPath ?? path.resolve(process.cwd(), "..", "registry");
      const tierDir = `tier-${event.toTier}`;
      const searchDir = path.join(root, tierDir);

      let foundPath: string | null = null;
      try {
        const files = await fs.readdir(searchDir);
        for (const file of files) {
          if (file.endsWith(".md") && file.includes(event.skillSlug)) {
            foundPath = path.join(searchDir, file);
            break;
          }
        }
      } catch {
        // Directory might not exist in dev or tests
      }

      if (!foundPath) {
        return { success: false, message: `Registry file was not found for ${event.skillSlug}; filesystem propagation was not performed.` };
      }

      const raw = await fs.readFile(foundPath, "utf8");
      const parsed = parseMarkdownFrontmatter(raw);
      parsed.data.status = event.toStage;
      parsed.data.tier = event.toTier;
      parsed.data.lastPromotedAt = event.timestamp;

      const updatedContent = stringifyMarkdownFrontmatter(parsed.content, parsed.data);
      await fs.writeFile(foundPath, updatedContent, "utf8");

      return { success: true, message: `Updated frontmatter in ${path.basename(foundPath)}.` };
    } catch (err) {
      return { success: false, message: err instanceof Error ? err.message : "Filesystem dispatch failed." };
    }
  }
}

/**
 * Database Target Handler: Updates Skill record in Prisma if configured.
 */
export class DatabaseTargetHandler implements TargetHandler {
  async dispatch(event: SkillPromotionEvent): Promise<{ success: boolean; message?: string }> {
    try {
      // Dynamic import to avoid hard dependency in non-DB environments
      const { prisma } = await import("../prisma");
      if (prisma?.skill) {
        const update = await prisma.skill.updateMany({
          where: { skillName: event.skillSlug },
          data: {
            status: event.toStage,
            tier: event.toTier,
            featureFlag: event.toStage === "stable" || event.toStage === "experimental",
          },
        });
        return update.count === 1
          ? { success: true, message: `Updated database skill ${event.skillSlug} to ${event.toStage}.` }
          : { success: false, message: `No database Skill record matched ${event.skillSlug}; database propagation was not performed.` };
      }
      return { success: false, message: "Database propagation is unavailable because Prisma Skill storage is not configured." };
    } catch (err) {
      return { success: false, message: `Database propagation failed: ${err instanceof Error ? err.name : "unknown"}` };
    }
  }
}

/**
 * Web Target Handler: Invalidates SSR/ISR web caches and emits dashboard event.
 */
export class WebTargetHandler implements TargetHandler {
  async dispatch(event: SkillPromotionEvent): Promise<{ success: boolean; message?: string }> {
    return { success: false, message: `Web cache invalidation is not configured; ${event.skillSlug} was not propagated to the web surface.` };
  }
}

/**
 * CLI Target Handler: Publishes event to CLI subscriber stream.
 */
export class CliTargetHandler implements TargetHandler {
  async dispatch(event: SkillPromotionEvent): Promise<{ success: boolean; message?: string }> {
    return { success: false, message: `CLI index regeneration is not configured; ${event.skillSlug} was not propagated to the CLI.` };
  }
}

/**
 * MCP Target Handler: Signals MCP server runtime of skill catalog update.
 */
export class McpTargetHandler implements TargetHandler {
  async dispatch(event: SkillPromotionEvent): Promise<{ success: boolean; message?: string }> {
    return { success: false, message: `MCP reload signaling is not configured; ${event.skillSlug} was not propagated to the MCP runtime.` };
  }
}

/**
 * Coordinates concurrent multi-target dispatching for SkillPromotionEvents.
 */
export class PromotionEventDispatcher {
  private handlers: Record<DispatchTarget, TargetHandler>;

  constructor(handlers?: Partial<Record<DispatchTarget, TargetHandler>>) {
    this.handlers = {
      filesystem: handlers?.filesystem ?? new FilesystemTargetHandler(),
      database: handlers?.database ?? new DatabaseTargetHandler(),
      web: handlers?.web ?? new WebTargetHandler(),
      cli: handlers?.cli ?? new CliTargetHandler(),
      mcp: handlers?.mcp ?? new McpTargetHandler(),
    };
  }

  async dispatchAll(
    event: SkillPromotionEvent
  ): Promise<Record<DispatchTarget, PromotionDispatchResult>> {
    const results: Partial<Record<DispatchTarget, PromotionDispatchResult>> = {};

    await Promise.all(
      event.targets.map(async (target) => {
        const handler = this.handlers[target];
        const start = Date.now();
        if (!handler) {
          results[target] = {
            target,
            success: false,
            message: `No handler registered for target ${target}`,
            latencyMs: 0,
          };
          return;
        }

        try {
          const outcome = await handler.dispatch(event);
          results[target] = {
            target,
            success: outcome.success,
            message: outcome.message,
            latencyMs: Date.now() - start,
          };
        } catch (err) {
          results[target] = {
            target,
            success: false,
            message: err instanceof Error ? err.message : "Dispatch error",
            latencyMs: Date.now() - start,
          };
        }
      })
    );

    return results as Record<DispatchTarget, PromotionDispatchResult>;
  }
}

export const promotionDispatcher = new PromotionEventDispatcher();
