/** Provider identifiers and credential environment names shared by the UI and API. */
export const MODEL_PROVIDER_CATALOG = [
  { slug: "anthropic", name: "Anthropic", envKey: "ANTHROPIC_API_KEY" },
  { slug: "gemini", name: "Google Gemini", envKey: "GEMINI_API_KEY" },
  { slug: "openai", name: "OpenAI", envKey: "OPENAI_API_KEY" },
  { slug: "mistral", name: "Mistral", envKey: "MISTRAL_API_KEY" },
  { slug: "openrouter", name: "OpenRouter", envKey: "OPENROUTER_API_KEY" },
] as const;

export type ModelProviderId = (typeof MODEL_PROVIDER_CATALOG)[number]["slug"];

export function isModelProviderId(value: string): value is ModelProviderId {
  return MODEL_PROVIDER_CATALOG.some((provider) => provider.slug === value);
}
