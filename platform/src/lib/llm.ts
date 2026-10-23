import "server-only";
import { getModelAdapter, type ModelMessage } from "./adapters";
import { getUserModelAdapter } from "./adapters/user-adapter";
import { prisma } from "./prisma";
import {
  normalizeUserModelProvider,
  USER_TEMPERATURE_MODES,
  USER_TEMPERATURE_VALUES,
} from "./user-settings-constants";
import {
  completeAiCostReservation,
  isAiCostTrackingEnabled,
  markAiCostReservationIndeterminate,
  recordAiCall,
  reserveAiCostBudget,
  type AiCallFeature,
} from "./ai-cost-tracker";

export interface LLMResponse {
  output: string;
  tokensUsed: number;
  provider: string;
  model: string;
  latencyMs: number;
}

export interface LLMCallOptions {
  temperature?: number;
  requireJson?: boolean;
  provider?: string;
  model?: string;
  maxTokens?: number;
  userId?: string;
  feature?: AiCallFeature;
}

export interface LlmCallConfiguration {
  adapter: ReturnType<typeof getModelAdapter>;
  temperature: number;
}

export interface LlmCallConfigurationDependencies {
  loadUserSettings(userId: string): Promise<{ defaultProvider: string; temperatureMode: string } | null>;
  resolveUserAdapter: typeof getUserModelAdapter;
  resolvePlatformAdapter: typeof getModelAdapter;
}

const productionConfigurationDependencies: LlmCallConfigurationDependencies = {
  loadUserSettings: (userId) => prisma.userSettings.findUnique({
    where: { userId },
    select: { defaultProvider: true, temperatureMode: true },
  }),
  resolveUserAdapter: getUserModelAdapter,
  resolvePlatformAdapter: getModelAdapter,
};

export async function resolveLlmCallConfiguration(
  options: Pick<LLMCallOptions, "userId" | "provider" | "model" | "temperature"> = {},
  dependencies: LlmCallConfigurationDependencies = productionConfigurationDependencies,
): Promise<LlmCallConfiguration> {
  const userSettings = options.userId
    ? await dependencies.loadUserSettings(options.userId)
    : null;
  const provider = options.provider ?? (userSettings
    ? normalizeUserModelProvider(userSettings.defaultProvider)
    : undefined);
  const adapter = options.userId
    ? await dependencies.resolveUserAdapter(options.userId, provider, options.model)
    : dependencies.resolvePlatformAdapter(provider, options.model);
  const temperatureMode = userSettings && USER_TEMPERATURE_MODES.includes(userSettings.temperatureMode as (typeof USER_TEMPERATURE_MODES)[number])
    ? userSettings.temperatureMode as (typeof USER_TEMPERATURE_MODES)[number]
    : "balanced";

  return {
    adapter,
    temperature: options.temperature ?? USER_TEMPERATURE_VALUES[temperatureMode],
  };
}

function approximateInputTokens(messages: ModelMessage[]): number {
  return Math.ceil(messages.reduce((characters, message) => characters + message.content.length, 0) / 4);
}

export async function callLLM(
  systemPrompt: string,
  userPrompt: string,
  options?: LLMCallOptions,
): Promise<LLMResponse> {
  const { adapter, temperature } = await resolveLlmCallConfiguration(options);
  const messages: ModelMessage[] = [];

  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt });
  }
  messages.push({ role: "user", content: userPrompt });

  const requestedModel = options?.model ?? adapter.defaultModel;
  const reservationId = await reserveAiCostBudget({
    userId: options?.userId,
    feature: options?.feature ?? "unspecified",
    provider: adapter.provider,
    model: requestedModel,
    inputTokens: approximateInputTokens(messages),
    outputTokens: 0,
    maximumOutputTokens: options?.maxTokens ?? 4096,
    latencyMs: 0,
  });

  let res;
  try {
    res = await adapter.execute({
      messages,
      temperature,
      requireJson: options?.requireJson ?? false,
      model: options?.model,
      maxTokens: options?.maxTokens,
      metadata: {
        classification: "public",
      },
    });
  } catch (error) {
    if (reservationId) {
      await markAiCostReservationIndeterminate(reservationId).catch(() => {
        console.error("[AI cost] Failed to preserve an indeterminate reservation.\n");
      });
    }
    throw error;
  }

  const costInput = {
    userId: options?.userId,
    feature: options?.feature ?? "unspecified",
    provider: adapter.provider,
    model: res.model,
    inputTokens: res.tokensUsed.input,
    outputTokens: res.tokensUsed.output,
    latencyMs: res.latencyMs,
  } as const;
  if (reservationId) {
    await completeAiCostReservation(reservationId, costInput);
  } else if (isAiCostTrackingEnabled()) {
    // Accounting is observability, not a reason to erase a successful model
    // response. Operators still get a concise error signal for diagnosis.
    void recordAiCall({
      ...costInput,
    }).catch((error) => {
      const reason = error instanceof Error ? error.name : "unknown";
      console.error(`[AI cost] Failed to persist completed-call attribution reason=${reason}\n`);
    });
  }

  return {
    output: res.content,
    tokensUsed: res.tokensUsed.total,
    provider: adapter.provider,
    model: res.model,
    latencyMs: res.latencyMs,
  };
}
