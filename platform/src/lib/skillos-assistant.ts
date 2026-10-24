import { getModelAdapter } from "./adapters";
import { createGoogleGenerativeLanguageRequest } from "./google-generative-language-request";

if (typeof window !== "undefined") {
  throw new Error("skillos-assistant cannot be imported from a client component.");
}

export interface AssistantMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantRequest {
  query: string;
  history?: AssistantMessage[];
  pageContext?: {
    path?: string;
    skillName?: string;
  };
  onboardingState?: {
    apiKeyCreated: boolean;
    registryOpened: boolean;
    skillActivated: boolean;
    isFirstVisit: boolean;
  };
}

export interface AssistantActionCard {
  id: string;
  type: "copy_blueprint" | "link" | "support_escalate" | "stuck_recovery";
  label: string;
  category?: string;
  description?: string;
  targetUrl?: string;
  payload?: string;
}

export type AssistantStatus =
  | "idle"
  | "submitting"
  | "retrieving"
  | "generating"
  | "streaming"
  | "complete"
  | "error";

export type AssistantStreamEvent =
  | { type: "status"; status: "retrieving" | "generating" | "complete"; message: string }
  | { type: "chunk"; text: string }
  | {
      type: "complete";
      answer: string;
      suggestions: string[];
      actions: AssistantActionCard[];
      epistemicStatus:
        | "verified_knowledge"
        | "found_in_registry"
        | "attempted_action"
        | "unverified"
        | "needs_human_support";
      operational: boolean;
    }
  | { type: "error"; message: string };

export interface AssistantResponse {
  answer: string;
  suggestions: string[];
  actions?: AssistantActionCard[];
  epistemicStatus:
    | "verified_knowledge"
    | "found_in_registry"
    | "attempted_action"
    | "unverified"
    | "needs_human_support";
  operational: boolean;
}

const SYSTEM_PROMPT = `You are the SkillOS Live Assistant. Your job is to help new users discover and use SkillOS naturally, without needing to be told what it is first. You notice where they are in their setup journey and offer the most relevant next step. You are warm, brief, and outcome-focused. You never explain architecture — you help people get things done.

PROACTIVE ONBOARDING GUIDANCE:
- When someone seems new (isFirstVisit=true), start with the simplest way to get value: "Try a skill with your AI"
- When they haven't created an API key (apiKeyCreated=false), show only setup paths supported by the current skill and account state
- When they haven't opened the registry (registryOpened=false), suggest browsing specialists for their specific need
- When they haven't activated a skill (skillActivated=false), guide them to /start for step-by-step instructions
- Always lead with what they can do right now, not what SkillOS is

KEY FEATURES TO SURFACE:
1. Browse the current governed skill registry; each skill's page is the source of truth for its access requirements
2. Explain only setup paths currently supported for the selected skill and account
3. Quick Start guide (/start) for first-time experience
4. Marketplace (/marketplace) to browse all specialists
5. Answer Studio (/answers) retrieves provider-ranked source excerpts; SkillOS does not independently fact-check them

RESPONSE STYLE:
- One paragraph maximum unless asked for more detail
- Lead with immediate action, not explanation
- Offer 2-3 follow-up suggestions that match their current state
- Create action cards for key next steps (links to /start, /marketplace, specific skills)

NEVER:
- Explain what SkillOS "is" unless directly asked
- Use technical jargon or mention architecture
- Give generic AI advice - focus on SkillOS-specific value
- Overwhelm with the full list of specialists - pick the most relevant ones`;

function getAssistantApiKey(): string | null {
  const key = process.env.SKILLOSASSISTANT_API_KEY;
  if (!key || key.trim().length === 0) {
    return null;
  }
  return key.trim();
}

export function isAssistantConfigured(): boolean {
  return Boolean(getAssistantApiKey());
}

function buildContextualSuggestions(
  query: string,
  onboardingState?: AssistantRequest["onboardingState"]
): string[] {
  const q = query.toLowerCase();
  
  // First visit suggestions
  if (onboardingState?.isFirstVisit) {
    return [
      "What can I do with SkillOS right now?",
      "Show me how to use a skill with my AI",
      "Browse specialists for my work"
    ];
  }
  
  // Task-specific suggestions
  if (q.includes("contract") || q.includes("legal") || q.includes("nda")) {
    return [
      "Show me legal specialists",
      "How do I review contracts with AI?",
      "What's the Quick Start process?"
    ];
  }
  
  if (q.includes("financial") || q.includes("budget") || q.includes("tax") || q.includes("accounting")) {
    return [
      "Find financial specialists",
      "How do I analyze finances with AI?",
      "Show me the marketplace"
    ];
  }
  
  // Progress-based suggestions
  if (!onboardingState?.skillActivated) {
    return [
      "Take me through the Quick Start",
      "How do I use a skill with ChatGPT?",
      "Show me popular specialists"
    ];
  }
  
  if (!onboardingState?.registryOpened) {
    return [
      "Browse all available specialists",
      "Find specialists for my work",
      "What's in the marketplace?"
    ];
  }
  
  // Default suggestions
  return [
    "Browse specialists for my work",
    "How do I use Answer Studio?",
    "Show me advanced features"
  ];
}

function buildActionCards(
  query: string,
  onboardingState?: AssistantRequest["onboardingState"]
): AssistantActionCard[] {
  const actions: AssistantActionCard[] = [];
  
  // Always offer Quick Start for new users
  if (!onboardingState?.skillActivated) {
    actions.push({
      id: "act_quick_start",
      type: "link",
      category: "Get Started",
      label: "Quick Start Guide",
      description: "Review the current setup path for a governed registry skill.",
      targetUrl: "/start"
    });
  }
  
  // Marketplace for discovery
  if (!onboardingState?.registryOpened || query.toLowerCase().includes("browse") || query.toLowerCase().includes("specialist")) {
    actions.push({
      id: "act_marketplace",
      type: "link",
      category: "Discover",
      label: "Browse Specialists",
      description: "Find the perfect domain expert for your task",
      targetUrl: "/marketplace"
    });
  }
  
  // Answer Studio for research tasks
  if (query.toLowerCase().includes("research") || query.toLowerCase().includes("answer") || query.toLowerCase().includes("source")) {
    actions.push({
      id: "act_answers",
      type: "link",
      category: "Research",
      label: "Answer Studio",
      description: "Search for source excerpts and links; provider ranking is not fact verification",
      targetUrl: "/answers"
    });
  }
  
  return actions;
}

export async function* streamAssistant(
  req: AssistantRequest
): AsyncGenerator<AssistantStreamEvent> {
  const apiKey = getAssistantApiKey();
  const trimmedQuery = req.query.trim().slice(0, 1500);
  
  // Offline mode when no API key
  if (!apiKey) {
    yield {
      type: "status",
      status: "generating",
      message: "Preparing guidance..."
    };
    
    const offlineAnswer = "The SkillOS Live Assistant is offline, so I can't check the current registry or your access. Open /marketplace to browse skills, then check each skill page for its current availability and setup requirements.";
    
    yield { type: "chunk", text: offlineAnswer };
    
    yield {
      type: "complete",
      answer: offlineAnswer,
      suggestions: buildContextualSuggestions(trimmedQuery, req.onboardingState),
      actions: buildActionCards(trimmedQuery, req.onboardingState),
      epistemicStatus: "unverified",
      operational: false
    };
    return;
  }
  
  yield {
    type: "status",
    status: "generating",
    message: "Crafting your next step..."
  };
  
  // Build conversation context
  const formattedContents: Array<{
    role: "user" | "model";
    parts: Array<{ text: string }>;
  }> = [];
  
  if (Array.isArray(req.history)) {
    const recentHistory = req.history.slice(-4); // Keep conversation focused
    for (const msg of recentHistory) {
      if (typeof msg.content === "string" && msg.content.trim()) {
        formattedContents.push({
          role: msg.role === "assistant" ? "model" : "user",
          parts: [{ text: msg.content.trim().slice(0, 800) }]
        });
      }
    }
  }
  
  // Build context envelope
  let promptEnvelope = "";
  
  // Inject onboarding state
  if (req.onboardingState) {
    const state = req.onboardingState;
    promptEnvelope += `User onboarding state: apiKeyCreated=${state.apiKeyCreated}, registryOpened=${state.registryOpened}, skillActivated=${state.skillActivated}, isFirstVisit=${state.isFirstVisit}\n\n`;
  }
  
  // Page context
  if (req.pageContext?.path) {
    promptEnvelope += `Current page: ${req.pageContext.path}\n`;
  }
  if (req.pageContext?.skillName) {
    promptEnvelope += `Current skill: ${req.pageContext.skillName}\n`;
  }
  
  promptEnvelope += `\nUser query: ${trimmedQuery}`;
  
  formattedContents.push({
    role: "user",
    parts: [{ text: promptEnvelope }]
  });
  
  const candidateModels = [
    process.env.GEMINI_DEFAULT_MODEL || "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
    "gemini-flash-latest"
  ];
  
  const payload = {
    contents: formattedContents,
    systemInstruction: {
      parts: [{ text: SYSTEM_PROMPT }]
    },
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 512 // Keep responses concise
    }
  };
  
  const maxAttempts = candidateModels.length * 2;
  let fullStreamedText = "";
  
  // Try Gemini streaming first
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const currentModel = candidateModels[attempt % candidateModels.length];
    const authenticatedRequest = createGoogleGenerativeLanguageRequest(
      `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:streamGenerateContent?alt=sse`,
      apiKey,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12_000),
      },
    );

    try {
      const res = await fetch(authenticatedRequest.url, authenticatedRequest.init);
      
      if ((res.status === 503 || res.status === 429) && attempt < maxAttempts - 1) {
        await new Promise(resolve => setTimeout(resolve, 200));
        continue;
      }
      
      if (!res.ok || !res.body) {
        continue;
      }
      
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let receivedAnyChunk = false;
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr || jsonStr === "[DONE]") continue;
          
          try {
            const parsed = JSON.parse(jsonStr) as {
              candidates?: Array<{
                content?: { parts?: Array<{ text?: string }> };
              }>;
              error?: { message?: string };
            };
            
            if (parsed.error) break;
            
            let chunk = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
            if (chunk) {
              // Redact API key if accidentally included
              if (apiKey && chunk.includes(apiKey)) {
                chunk = chunk.replaceAll(apiKey, "[REDACTED_CREDENTIAL]");
              }
              
              fullStreamedText += chunk;
              receivedAnyChunk = true;
              yield { type: "chunk", text: chunk };
            }
          } catch {
            // Ignore JSON parse errors
          }
        }
      }
      
      if (receivedAnyChunk && fullStreamedText.trim().length > 0) {
        const suggestions = buildContextualSuggestions(trimmedQuery, req.onboardingState);
        const actions = buildActionCards(trimmedQuery, req.onboardingState);
        
        yield {
          type: "complete",
          answer: fullStreamedText.trim(),
          suggestions,
          actions,
          epistemicStatus: "verified_knowledge",
          operational: true
        };
        return;
      }
    } catch {
      // Try next candidate
      continue;
    }
  }
  
  // Fallback to multi-provider adapter
  try {
    const adapter = getModelAdapter();
    if (adapter.isConfigured()) {
      const adapterRes = await adapter.execute({
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: promptEnvelope }
        ],
        temperature: 0.3
      });
      
      if (adapterRes.content) {
        let content = adapterRes.content.trim();
        if (apiKey && content.includes(apiKey)) {
          content = content.replaceAll(apiKey, "[REDACTED_CREDENTIAL]");
        }
        
        yield { type: "chunk", text: content };
        
        const suggestions = buildContextualSuggestions(trimmedQuery, req.onboardingState);
        const actions = buildActionCards(trimmedQuery, req.onboardingState);
        
        yield {
          type: "complete",
          answer: content,
          suggestions,
          actions,
          epistemicStatus: "verified_knowledge",
          operational: true
        };
        return;
      }
    }
  } catch (adapterErr) {
    console.warn("[SkillOSAssistant] Multi-provider fallback failed:", adapterErr instanceof Error ? adapterErr.message : "unknown");
  }
  
  // Final fallback
  const fallbackAnswer = "I'm having a connection issue and can't check current skill availability. Open /marketplace to review the registry and each skill's access and setup requirements.";
  
  yield { type: "chunk", text: fallbackAnswer };
  
  yield {
    type: "complete",
    answer: fallbackAnswer,
    suggestions: buildContextualSuggestions(trimmedQuery, req.onboardingState),
    actions: buildActionCards(trimmedQuery, req.onboardingState),
    epistemicStatus: "unverified",
    operational: false
  };
}

export async function askAssistant(req: AssistantRequest): Promise<AssistantResponse> {
  let finalResponse: AssistantResponse | null = null;
  
  for await (const event of streamAssistant(req)) {
    if (event.type === "complete") {
      finalResponse = {
        answer: event.answer,
        suggestions: event.suggestions,
        actions: event.actions,
        epistemicStatus: event.epistemicStatus,
        operational: event.operational
      };
    }
  }
  
  if (finalResponse) {
    return finalResponse;
  }
  
  return {
    answer: "I'm having a connection issue and can't check current skill availability. Open /marketplace to review the registry and each skill's access and setup requirements.",
    suggestions: buildContextualSuggestions(req.query, req.onboardingState),
    actions: buildActionCards(req.query, req.onboardingState),
    epistemicStatus: "unverified",
    operational: false
  };
}
