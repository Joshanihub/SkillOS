import type { ModelAdapter, ModelRequest, ModelResponse } from "./index";

export class MockAdapter implements ModelAdapter {
  readonly id = "mock";
  readonly provider = "mock" as const;
  readonly defaultModel: string;
  private cannedResponse?: string;

  constructor(model?: string, cannedResponse?: string) {
    this.defaultModel = model || "mock-deterministic-v1";
    this.cannedResponse = cannedResponse;
  }

  isConfigured(): boolean {
    return true;
  }

  setCannedResponse(response: string): void {
    this.cannedResponse = response;
  }

  async execute(request: ModelRequest): Promise<ModelResponse> {
    const startTime = Date.now();
    const lastUserMessage = [...request.messages].reverse().find((m) => m.role === "user")?.content || "";

    let content = this.cannedResponse;
    if (!content) {
      if (request.requireJson) {
        content = JSON.stringify({
          status: "success",
          verdict: "pass",
          reasoning: "Mock adapter evaluation verified successfully.",
          score: 95,
          timestamp: new Date().toISOString(),
        });
      } else {
        content = `[Mock Model Response] Processed request successfully for: ${lastUserMessage.slice(0, 100)}`;
      }
    }

    const inputTokens = Math.max(1, Math.round(lastUserMessage.length / 4));
    const outputTokens = Math.max(1, Math.round(content.length / 4));

    return {
      content,
      tokensUsed: {
        input: inputTokens,
        output: outputTokens,
        total: inputTokens + outputTokens,
      },
      model: request.model || this.defaultModel,
      latencyMs: Date.now() - startTime,
      finishReason: "stop",
    };
  }
}
