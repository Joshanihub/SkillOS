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
import { createGoogleGenerativeLanguageRequest } from "../../google-generative-language-request";

interface ProviderModelSummary {
  provider: string;
  configured: boolean;
  modelCount: number;
  sampleModels: string[];
  error?: string;
}

export function createUnconfiguredProviderModelSummary(provider: string): ProviderModelSummary {
  return { provider, configured: false, modelCount: 0, sampleModels: [] };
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
        return createUnconfiguredProviderModelSummary("Anthropic");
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
        return createUnconfiguredProviderModelSummary("OpenAI");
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
        return createUnconfiguredProviderModelSummary("Google");
      }

      try {
        const authenticatedRequest = createGoogleGenerativeLanguageRequest(
          "https://generativelanguage.googleapis.com/v1beta/models",
          apiKey,
        );
        const res = await fetch(authenticatedRequest.url, authenticatedRequest.init);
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
