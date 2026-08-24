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
  }
): Promise<LLMResponse> {
  const temperature = options?.temperature ?? 0.2;
  const requireJson = options?.requireJson ?? false;

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const openAIKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (anthropicKey) {
    return callAnthropic(anthropicKey, systemPrompt, userPrompt, temperature);
  } else if (openAIKey) {
    return callOpenAI(openAIKey, systemPrompt, userPrompt, temperature, requireJson);
  } else if (geminiKey) {
    return callGemini(geminiKey, systemPrompt, userPrompt, temperature, requireJson);
  } else {
    throw new Error("No LLM provider configured. Set ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY in your environment.");
  }
}

async function callAnthropic(apiKey: string, systemPrompt: string, userPrompt: string, temperature: number): Promise<LLMResponse> {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-3-5-sonnet-20240620",
      max_tokens: 4096,
      temperature,
      system: systemPrompt || undefined,
      messages: [{ role: "user", content: userPrompt }],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  
  const data = await response.json();
  if (!response.ok) {
    throw new Error(`Anthropic API error: ${data.error?.message ?? response.statusText}`);
  }
  
  return {
    output: data.content[0].text,
    tokensUsed: data.usage.input_tokens + data.usage.output_tokens
  };
}

async function callOpenAI(apiKey: string, systemPrompt: string, userPrompt: string, temperature: number, requireJson: boolean): Promise<LLMResponse> {
  const messages = [];
  if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
  messages.push({ role: "user", content: userPrompt });

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages,
      temperature,
      response_format: requireJson ? { type: "json_object" } : undefined,
    }),
    signal: AbortSignal.timeout(60_000),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(`OpenAI API error: ${data.error?.message ?? response.statusText}`);
  }

  return {
    output: data.choices[0].message.content,
    tokensUsed: data.usage.total_tokens
  };
}

async function callGemini(apiKey: string, systemPrompt: string, userPrompt: string, temperature: number, requireJson: boolean): Promise<LLMResponse> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${apiKey}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      system_instruction: systemPrompt ? {
        parts: [{ text: systemPrompt }]
      } : undefined,
      contents: [{
        role: "user",
        parts: [{ text: userPrompt }]
      }],
      generationConfig: {
        temperature,
        responseMimeType: requireJson ? "application/json" : "text/plain",
      }
    }),
    signal: AbortSignal.timeout(60_000),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(`Gemini API error: ${data.error?.message ?? response.statusText}`);
  }

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  const tokensUsed = data.usageMetadata?.totalTokenCount ?? 0;
  
  return {
    output: text,
    tokensUsed
  };
}
