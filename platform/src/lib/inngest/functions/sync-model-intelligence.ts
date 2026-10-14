/**
 * SkillOS Labs Inc Platform — Model Intelligence Living Skill Inngest Sync Job
 *
 * Daily job to probe provider model listing endpoints (Anthropic, OpenAI, Google)
 * and maintain the live model intelligence directory.
 *
 * Schedule: Daily at 00:00 UTC, or triggered via event "model/sync.requested".
 */
import "server-only";

import { inngest } from "../client";

interface ProviderModelSummary {
  provider: string;
  configured: boolean;
  modelCount: number;
  sampleModels: string[];
  error?: string;
}

export const syncModelIntelligence = inngest.createFunction(
  {
    id: "sync-model-intelligence",
    name: "Sync Model Intelligence Living Skill",
    retries: 2,
    triggers: [
      { cron: "0 0 * * *" }, // Daily at midnight UTC
      { event: "model/sync.requested" },
    ],
  },
  async ({ step }) => {
    // ── 1. Probe Anthropic Models ─────────────────────────────────────────
    const anthropicResult = await step.run("sync-anthropic-models", async (): Promise<ProviderModelSummary> => {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) {
        return {
          provider: "Anthropic",
          configured: false,
          modelCount: 0,
          sampleModels: ["claude-3-7-sonnet-20250219", "claude-3-5-sonnet-20241022", "claude-3-5-haiku-20241022", "claude-sonnet-5"],
        };
      }

      try {
        const res = await fetch("https://api.anthropic.com/v1/models", {
          headers: {
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          },
        });

        if (!res.ok) {
          return {
            provider: "Anthropic",
            configured: true,
            modelCount: 0,
            sampleModels: [],
            error: `HTTP ${res.status}: ${res.statusText}`,
          };
        }

        const data = (await res.json()) as { data?: Array<{ id: string }> };
        const models = (data.data || []).map((m) => m.id);
        return {
          provider: "Anthropic",
          configured: true,
          modelCount: models.length,
          sampleModels: models.slice(0, 5),
        };
      } catch (err) {
        return {
          provider: "Anthropic",
          configured: true,
          modelCount: 0,
          sampleModels: [],
          error: err instanceof Error ? err.message : "Fetch failed",
        };
      }
    });

    // ── 2. Probe OpenAI Models ────────────────────────────────────────────
    const openaiResult = await step.run("sync-openai-models", async (): Promise<ProviderModelSummary> => {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        return {
          provider: "OpenAI",
          configured: false,
          modelCount: 0,
          sampleModels: ["gpt-4o", "gpt-4o-mini", "o1", "o3-mini"],
        };
      }

      try {
        const res = await fetch("https://api.openai.com/v1/models", {
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
        });

        if (!res.ok) {
          return {
            provider: "OpenAI",
            configured: true,
            modelCount: 0,
            sampleModels: [],
            error: `HTTP ${res.status}: ${res.statusText}`,
          };
        }

        const data = (await res.json()) as { data?: Array<{ id: string }> };
        const models = (data.data || []).map((m) => m.id);
        return {
          provider: "OpenAI",
          configured: true,
          modelCount: models.length,
          sampleModels: models.filter((m) => m.startsWith("gpt-") || m.startsWith("o1") || m.startsWith("o3")).slice(0, 5),
        };
      } catch (err) {
        return {
          provider: "OpenAI",
          configured: true,
          modelCount: 0,
          sampleModels: [],
          error: err instanceof Error ? err.message : "Fetch failed",
        };
      }
    });

    // ── 3. Probe Google Gemini Models ─────────────────────────────────────
    const googleResult = await step.run("sync-google-models", async (): Promise<ProviderModelSummary> => {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return {
          provider: "Google",
          configured: false,
          modelCount: 0,
          sampleModels: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash", "gemini-3.8-flash"],
        };
      }

      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
        if (!res.ok) {
          return {
            provider: "Google",
            configured: true,
            modelCount: 0,
            sampleModels: [],
            error: `HTTP ${res.status}: ${res.statusText}`,
          };
        }

        const data = (await res.json()) as { models?: Array<{ name: string }> };
        const models = (data.models || []).map((m) => m.name.replace(/^models\//, ""));
        return {
          provider: "Google",
          configured: true,
          modelCount: models.length,
          sampleModels: models.slice(0, 5),
        };
      } catch (err) {
        return {
          provider: "Google",
          configured: true,
          modelCount: 0,
          sampleModels: [],
          error: err instanceof Error ? err.message : "Fetch failed",
        };
      }
    });

    // ── 4. Log and Summarize ──────────────────────────────────────────────
    return await step.run("record-sync-summary", async () => {
      const summary = {
        syncedAt: new Date().toISOString(),
        providers: [anthropicResult, openaiResult, googleResult],
      };
      console.log("[model-intelligence-sync] Completed:", JSON.stringify(summary));
      return summary;
    });
  }
);
