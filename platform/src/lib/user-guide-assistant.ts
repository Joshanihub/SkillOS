import {
  findMatchingSkills,
  formatPlatformHealthObservation,
  getPlatformHealthOverview,
  searchHelpTopics,
  type SkillSummaryResult,
} from "./assistant-tools";
import {
  getSupportChannels,
  formatSupportHandoffMessage,
  type SupportChannel,
} from "./support-channels";
import { getModelAdapter } from "./adapters";
import { createGoogleGenerativeLanguageRequest } from "./google-generative-language-request";

if (typeof window !== "undefined") {
  throw new Error("user-guide-assistant cannot be imported from a client component.");
}

export interface GuideMessage {
  role: "user" | "assistant";
  content: string;
}

export interface UserGuideRequest {
  query: string;
  history?: GuideMessage[];
  pageContext?: {
    path?: string;
    skillName?: string;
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

export type GuideStreamEvent =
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
      supportHandoff?: {
        summary: string;
        channels: SupportChannel[];
        handoffText: string;
      };
    }
  | { type: "error"; message: string };

export interface UserGuideResponse {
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
  supportHandoff?: {
    summary: string;
    channels: SupportChannel[];
    handoffText: string;
  };
}

const SYSTEM_PROMPT = `You are the SkillOS Assistant and Product Guide.
Your purpose is to help users—including non-technical people who use any AI assistant (ChatGPT, Claude, Cursor, Gemini, Copilot, local models) or business applications—get their work done using SkillOS without needing developer assistance.

CRITICAL TRUST RULE: NEVER PRETEND.
- Do NOT claim you ran an action if you didn't.
- Do NOT pretend a tool or external server succeeded when it wasn't confirmed.
- Distinguish clearly between:
  "I know" (verified platform facts)
  "I found" (skills/evidence located in SkillOS)
  "I attempted" (checks executed)
  "I could not verify" (when evidence or external tools are absent)
  "I need human assistance" (when the user should contact the SkillOS team).

SKILLOS PRODUCT PRINCIPLES:
1. SkillOS supports copy/paste skill blueprints and MCP-compatible tools. Use the current registry observations and each skill's live accessLevel; never state fixed skill or tool counts, protocol versions, prices, plan names, or plan-to-skill mappings unless the current platform result or account surface proves them. An accessLevel category is not itself a subscription plan.
2. NEVER favor or single out ChatGPT over other AI assistants. Always treat ChatGPT, Claude, Cursor, Gemini, and open-source models with equal priority.
3. Never promise that an account, API key, payment, or terminal is or is not required for every skill. Check the current skill and account access information; if it is unavailable, say the requirement is unverified.
4. Answer Studio (/answers) retrieves provider-ranked source excerpts; citations link to sources but are not independently fact-checked by SkillOS.
5. If something fails, always follow: What happened → Why it happened → What to do next.
6. If the user says "I'm stuck" or asks for human help, immediately provide friendly escalation.

OUTPUT STYLE & CONVERSATIONAL STRUCTURE:
- Direct, conversational, warm, and concise. Be a personal guide, not a documentation index.
- STRUCTURE:
  1. Lead with the direct answer in the very first 1–2 sentences.
  2. Follow with a brief, friendly clarification or context (1 short paragraph).
  3. Offer a clear, actionable next step or clarifying question.
- Do NOT dump the full list of specialist blueprints or comprehensive architecture specifications unless explicitly asked.
- Avoid developer jargon (no "AST", "gRPC", "Ed25519", "worker threads", "Prisma") unless specifically asked.
- Maximum 2 short paragraphs or 3 tight bullet points. Keep it punchy and approachable.`;

function getGeminiApiKey(): string | null {
  const key = process.env.SKILLOSUSERGUIDE_API_KEY;
  if (!key || key.trim().length === 0) {
    return null;
  }
  return key.trim();
}

export function isUserGuideConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

/** Check if the user is asking for human support or indicating they are stuck */
function isHumanSupportOrStuckIntent(query: string): boolean {
  const q = query.toLowerCase();
  return (
    q.includes("i'm stuck") ||
    q.includes("im stuck") ||
    q.includes("stuck") ||
    q.includes("human support") ||
    q.includes("talk to a human") ||
    q.includes("contact support") ||
    q.includes("contact someone") ||
    q.includes("need a human") ||
    q.includes("speak to a person") ||
    q.includes("call support")
  );
}

function buildDynamicSuggestions(query: string, matchedSkills: SkillSummaryResult[]): string[] {
  const q = query.toLowerCase();
  if (q.includes("contract") || q.includes("legal") || q.includes("nda") || q.includes("agreement")) {
    return [
      "What type of contract is it?",
      "Show me legal specialists",
      "How do I use this with Claude?",
    ];
  }
  if (q.includes("financial") || q.includes("tax") || q.includes("accounting") || q.includes("invoice")) {
    return [
      "Show me financial specialists",
      "How do I analyze financial statements?",
      "Open Quick Start guide",
    ];
  }
  if (q.includes("how do i") || q.includes("how to use") || q.includes("start")) {
    return [
      "Show me the Quick Start",
      "How does SkillOS work with Claude?",
      "Can I use this on my phone?",
    ];
  }
  if (matchedSkills.length > 0) {
    return [
      `Show me ${matchedSkills[0].displayName}`,
      "How do I use this with my AI?",
      "Open Quick Start guide",
    ];
  }
  return [
    "How do I use a skill with my AI?",
    "Which specialist is best for contract review?",
    "How do I search and review source excerpts?",
  ];
}

function buildActionCards(matchedSkills: SkillSummaryResult[]): AssistantActionCard[] {
  const actions: AssistantActionCard[] = [];
  if (matchedSkills.length > 0) {
    const topSkill = matchedSkills[0];
    actions.push({
      id: `act_view_${topSkill.skillName}`,
      type: "link",
      category: "Recommended Specialist",
      label: topSkill.displayName,
      description: topSkill.description ? `${topSkill.description.slice(0, 75)}…` : "Canonical domain blueprint",
      targetUrl: topSkill.url,
    });
  }
  actions.push({
    id: "act_quick_start",
    type: "link",
    category: "Getting Started",
    label: "Quick Start Guide",
    description: "Learn how to use any SkillOS skill with your AI in seconds (no setup).",
    targetUrl: "/start",
  });
  return actions;
}

export async function* streamUserGuideAssistant(
  req: UserGuideRequest
): AsyncGenerator<GuideStreamEvent> {
  const apiKey = getGeminiApiKey();
  const trimmedQuery = req.query.trim().slice(0, 1500);
  const channels = getSupportChannels().filter((c) => c.isAvailable);

  // 1. Direct "I'm stuck" / Human Support Escalation Handler
  if (isHumanSupportOrStuckIntent(trimmedQuery)) {
    yield {
      type: "status",
      status: "generating",
      message: "Preparing support recovery…",
    };

    const handoffText = formatSupportHandoffMessage({
      summary: "User requested human assistance or recovery support",
      affectedPage: req.pageContext?.path,
      affectedSkill: req.pageContext?.skillName,
      timestamp: new Date().toISOString(),
    });

    const stuckAnswer =
      "I'm here to help you get unstuck! If we can't solve it immediately from here, our team is directly available on WhatsApp, Email, Instagram, and Reddit.";

    yield { type: "chunk", text: stuckAnswer };

    yield {
      type: "complete",
      answer: stuckAnswer,
      epistemicStatus: "needs_human_support",
      operational: true,
      suggestions: [
        "Tell me what you're trying to accomplish",
        "Take me to the Quick Start guide",
        "Open WhatsApp support",
      ],
      actions: [
        {
          id: "act_stuck_guide",
          type: "link",
          category: "Getting Started",
          label: "Open Quick Start Guide",
          description: "Learn how to use SkillOS blueprints with your AI.",
          targetUrl: "/start",
        },
        {
          id: "act_contact_human",
          type: "support_escalate",
          category: "Human Support",
          label: "Contact Human Support Team",
          description: "Reach Joshua and the SkillOS team directly on WhatsApp or Email.",
          targetUrl: channels[0]?.actionUrl || "mailto:support@founderskillos.xyz",
        },
      ],
      supportHandoff: {
        summary: "User requested human recovery assistance",
        channels,
        handoffText,
      },
    };
    return;
  }

  // 2. Offline Mode (when API key is not configured)
  if (!apiKey) {
    yield {
      type: "status",
      status: "generating",
      message: "Preparing offline guidance…",
    };

    const offlineAnswer =
      "The SkillOS Guide is offline and cannot verify the current registry or access requirements. Open /marketplace to browse skills, then check each skill page for its availability and setup guidance.";

    yield { type: "chunk", text: offlineAnswer };

    yield {
      type: "complete",
      answer: offlineAnswer,
      epistemicStatus: "unverified",
      operational: false,
      suggestions: [
        "How do I use a skill with my AI?",
        "Where can I find specialists?",
        "What is Answer Studio?",
      ],
      actions: [
        {
          id: "act_offline_start",
          type: "link",
          category: "Getting Started",
          label: "Open Quick Start Guide",
          description: "Review current setup guidance for using a registry skill with your AI.",
          targetUrl: "/start",
        },
        {
          id: "act_offline_marketplace",
          type: "link",
          category: "Browse Catalog",
          label: "Browse Specialists",
          description: "Browse the current registry; availability depends on each skill's access requirements.",
          targetUrl: "/marketplace",
        },
      ],
    };
    return;
  }

  // 3. Grounding & Safe Knowledge Retrieval
  yield {
    type: "status",
    status: "retrieving",
    message: "Finding the right SkillOS guidance…",
  };

  const [matchedSkills, healthInfo] = await Promise.all([
    findMatchingSkills(trimmedQuery, 3).catch(() => [] as SkillSummaryResult[]),
    getPlatformHealthOverview().catch(() => null),
  ]);

  if (matchedSkills.length > 0) {
    yield {
      type: "status",
      status: "retrieving",
      message: "Checking the SkillOS registry…",
    };
  }

  let contextualData = "";
  if (matchedSkills.length > 0) {
    contextualData += `\n<skills_found_in_registry>\n` +
      matchedSkills
        .map(
          (s) =>
            `- ${s.displayName} (${s.skillName}): Domain=${s.domain}, Tier=${s.tier}, Access=${s.accessLevel}. Summary: ${s.description}`
        )
        .join("\n") +
      `\n</skills_found_in_registry>\n`;
  }

  if (healthInfo) {
    contextualData += `\n${formatPlatformHealthObservation(healthInfo)}\n`;
  }

  // Assemble Provider-Neutral Multi-Model Payload
  const candidateModels = [
    process.env.GEMINI_DEFAULT_MODEL || "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
    "gemini-flash-latest",
  ];

  const formattedContents: Array<{
    role: "user" | "model";
    parts: Array<{ text: string }>;
  }> = [];

  if (Array.isArray(req.history)) {
    const recentHistory = req.history.slice(-6);
    for (const msg of recentHistory) {
      if (typeof msg.content === "string" && msg.content.trim()) {
        formattedContents.push({
          role: msg.role === "assistant" ? "model" : "user",
          parts: [{ text: msg.content.trim().slice(0, 1000) }],
        });
      }
    }
  }

  let promptEnvelope = "";
  if (req.pageContext?.path) {
    promptEnvelope += `[User's Current Page: "${req.pageContext.path}"]\n`;
  }
  if (req.pageContext?.skillName) {
    promptEnvelope += `[User's Current Skill: "${req.pageContext.skillName}"]\n`;
  }
  if (contextualData) {
    promptEnvelope += `[Verified Grounded System Information:\n${contextualData}]\n`;
  }
  promptEnvelope += `\n<user_query>\n${trimmedQuery}\n</user_query>`;

  formattedContents.push({
    role: "user",
    parts: [{ text: promptEnvelope }],
  });

  const payload = {
    contents: formattedContents,
    systemInstruction: {
      parts: [{ text: SYSTEM_PROMPT }],
    },
    generationConfig: {
      temperature: 0.25,
      maxOutputTokens: 1024,
    },
  };

  yield {
    type: "status",
    status: "generating",
    message: "Putting the answer together…",
  };

  const maxAttempts = candidateModels.length * 2;
  let fullStreamedText = "";

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const currentModel = candidateModels[attempt % candidateModels.length];
    const authenticatedRequest = createGoogleGenerativeLanguageRequest(
      `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:streamGenerateContent?alt=sse`,
      apiKey,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      },
    );

    try {
      const res = await fetch(authenticatedRequest.url, authenticatedRequest.init);

      if ((res.status === 503 || res.status === 429) && attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 300));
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
              if (apiKey && chunk.includes(apiKey)) {
                chunk = chunk.replaceAll(apiKey, "[REDACTED_CREDENTIAL]");
              }
              fullStreamedText += chunk;
              receivedAnyChunk = true;
              yield { type: "chunk", text: chunk };
            }
          } catch {
            // ignore JSON parse chunk error
          }
        }
      }

      if (receivedAnyChunk && fullStreamedText.trim().length > 0) {
        const actions = buildActionCards(matchedSkills);
        const dynamicSuggestions = buildDynamicSuggestions(trimmedQuery, matchedSkills);

        yield {
          type: "complete",
          answer: fullStreamedText.trim(),
          suggestions: dynamicSuggestions,
          actions,
          epistemicStatus: matchedSkills.length > 0 ? "found_in_registry" : "verified_knowledge",
          operational: true,
        };
        return;
      }
    } catch {
      // try next candidate
      continue;
    }
  }

  // Multi-provider fallback: if Gemini candidate streaming fails, attempt getModelAdapter()
  try {
    const adapter = getModelAdapter();
    if (adapter.isConfigured()) {
      const adapterRes = await adapter.execute({
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: promptEnvelope },
        ],
        temperature: 0.25,
      });

      if (adapterRes.content) {
        let content = adapterRes.content.trim();
        if (apiKey && content.includes(apiKey)) {
          content = content.replaceAll(apiKey, "[REDACTED_CREDENTIAL]");
        }
        yield { type: "chunk", text: content };
        const actions = buildActionCards(matchedSkills);
        const dynamicSuggestions = buildDynamicSuggestions(trimmedQuery, matchedSkills);

        yield {
          type: "complete",
          answer: content,
          suggestions: dynamicSuggestions,
          actions,
          epistemicStatus: matchedSkills.length > 0 ? "found_in_registry" : "verified_knowledge",
          operational: true,
        };
        return;
      }
    }
  } catch (adapterErr) {
    console.warn("[UserGuideAssistant] Multi-provider fallback failed:", adapterErr instanceof Error ? adapterErr.message : "unknown");
  }

  // Graceful offline fallback
  const fallbackAnswer =
    "I ran into a temporary network delay, but you can get started right away: open the Quick Start guide (/start) or click 'Use with your AI' on any skill detail page to copy the expert instructions directly into your assistant.";

  yield { type: "chunk", text: fallbackAnswer };
  yield {
    type: "complete",
    answer: fallbackAnswer,
    epistemicStatus: "unverified",
    suggestions: [
      "Open Quick Start guide",
      "Browse available specialists",
      "Contact human support",
    ],
    actions: [
      {
        id: "act_fallback_start",
        type: "link",
        category: "Getting Started",
        label: "Open Quick Start Guide",
        description: "Copy expert blueprints to any AI assistant immediately.",
        targetUrl: "/start",
      },
    ],
    operational: false,
  };
}

export async function askUserGuideAssistant(
  req: UserGuideRequest
): Promise<UserGuideResponse> {
  let finalResponse: UserGuideResponse | null = null;

  for await (const event of streamUserGuideAssistant(req)) {
    if (event.type === "complete") {
      finalResponse = {
        answer: event.answer,
        suggestions: event.suggestions,
        actions: event.actions,
        epistemicStatus: event.epistemicStatus,
        operational: event.operational,
        supportHandoff: event.supportHandoff,
      };
    }
  }

  if (finalResponse) {
    return finalResponse;
  }

  return {
    answer:
      "I ran into a temporary network delay, but you can get started right away: open the Quick Start guide (/start) or click 'Use with your AI' on any skill detail page to copy the expert instructions directly into your assistant.",
    epistemicStatus: "unverified",
    suggestions: [
      "Open Quick Start guide",
      "Browse available specialists",
      "Contact human support",
    ],
    actions: [
      {
        id: "act_fallback_start",
        type: "link",
        category: "Getting Started",
        label: "Open Quick Start Guide",
        description: "Copy expert blueprints to any AI assistant immediately.",
        targetUrl: "/start",
      },
    ],
    operational: false,
  };
}
