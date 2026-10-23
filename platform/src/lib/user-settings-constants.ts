/** Shared persisted preference values for the settings API and UI. */
export const USER_MODEL_PROVIDERS = [
  "anthropic",
  "openai",
  "gemini",
  "mistral",
  "openrouter",
  "resilient",
] as const;

export type UserModelProvider = (typeof USER_MODEL_PROVIDERS)[number];

export const DEFAULT_USER_MODEL_PROVIDER: UserModelProvider = "resilient";

export const USER_MODEL_PROVIDER_ALIASES: Record<string, UserModelProvider> = {
  google: "gemini",
  "google-gemini": "gemini",
};

export function normalizeUserModelProvider(value: string | null | undefined): UserModelProvider {
  if (USER_MODEL_PROVIDERS.includes(value as UserModelProvider)) return value as UserModelProvider;
  return (value && USER_MODEL_PROVIDER_ALIASES[value]) || DEFAULT_USER_MODEL_PROVIDER;
}

export const USER_MODEL_PROVIDER_LABELS: Record<(typeof USER_MODEL_PROVIDERS)[number], string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Google Gemini",
  mistral: "Mistral",
  openrouter: "OpenRouter",
  resilient: "Configured-provider fallback",
};

export const USER_TEMPERATURE_MODES = ["precise", "balanced", "creative"] as const;
export const USER_TEMPERATURE_VALUES: Record<(typeof USER_TEMPERATURE_MODES)[number], number> = {
  precise: 0.1,
  balanced: 0.2,
  creative: 0.7,
};
