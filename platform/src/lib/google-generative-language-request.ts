const GOOGLE_GENERATIVE_LANGUAGE_ORIGIN = "https://generativelanguage.googleapis.com";

/** Build an authenticated Gemini request without putting credentials in the URL. */
export function createGoogleGenerativeLanguageRequest(
  endpoint: string | URL,
  apiKey: string,
  init: RequestInit = {},
): { url: URL; init: RequestInit } {
  const url = new URL(endpoint);
  if (url.origin !== GOOGLE_GENERATIVE_LANGUAGE_ORIGIN || url.username || url.password) {
    throw new TypeError("Gemini requests must target the Google Generative Language API over HTTPS.");
  }
  if (url.searchParams.has("key")) {
    throw new TypeError("Gemini API keys must be sent in the x-goog-api-key header, not the URL.");
  }
  if (typeof apiKey !== "string" || apiKey.trim().length === 0) {
    throw new TypeError("A Gemini API key is required.");
  }

  const headers = new Headers(init.headers);
  headers.set("x-goog-api-key", apiKey.trim());
  return { url, init: { ...init, headers } };
}
