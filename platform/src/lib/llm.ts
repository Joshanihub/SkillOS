import { getModelAdapter, type ModelMessage } from "./adapters";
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

function approximateInputTokens(messages: ModelMessage[]): number {
  return Math.ceil(messages.reduce((characters, message) => characters + message.content.length, 0) / 4);
}

export async function callLLM(
  systemPrompt: string,
  userPrompt: string,
  options?: LLMCallOptions,
): Promise<LLMResponse> {
  const adapter = getModelAdapter(options?.provider, options?.model);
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
      temperature: options?.temperature ?? 0.2,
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
