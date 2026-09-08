import { getModelAdapter, type ModelMessage } from "./adapters";

export interface LLMResponse {
  output: string;
  tokensUsed: number;
}

export async function callLLM(
  systemPrompt: string,
  userPrompt: string,
  options?: {
    temperature?: number;
    requireJson?: boolean;
    provider?: string;
    model?: string;
  }
): Promise<LLMResponse> {
  const adapter = getModelAdapter(options?.provider, options?.model);
  const messages: ModelMessage[] = [];

  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt });
  }
  messages.push({ role: "user", content: userPrompt });

  const res = await adapter.execute({
    messages,
    temperature: options?.temperature ?? 0.2,
    requireJson: options?.requireJson ?? false,
    model: options?.model,
  });

  return {
    output: res.content,
    tokensUsed: res.tokensUsed.total,
  };
}
