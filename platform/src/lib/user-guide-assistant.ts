import {
  findMatchingSkills,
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
  targetUrl?: string;
  payload?: string;
}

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
1. SkillOS is strictly AI-agnostic. It equips ANY AI assistant (ChatGPT, Claude, Cursor, Gemini, local models, or corporate tools) with 53 canonical domain specialist blueprints (SDS 1.0).
2. NEVER favor or single out ChatGPT over other AI assistants. Always treat ChatGPT, Claude, Cursor, Gemini, and open-source models with equal priority.
3. Non-technical users do NOT need API keys, developer configurations, or terminal commands to use SkillOS. They can simply pick a skill on /start or /marketplace, click "Use with your AI", copy the blueprint, and paste it into their preferred chat tool!
4. Answer Studio (/answers) allows researching questions with verified citations and evidence receipts.
5. If something fails, always follow: What happened → Why it happened → What to do next.
6. If the user says "I'm stuck" or asks for human help, immediately provide friendly escalation.

OUTPUT STYLE:
- Clear, concise, structured, warm, and practical.
- Keep responses within 2 to 4 concise paragraphs or clean numbered lists.
- Avoid developer jargon (e.g., no "AST", "gRPC", "Ed25519", "worker threads", "Prisma") unless specifically asked.
- Provide actionable next steps.`;

function getGeminiApiKey(): string | null {
  const key = process.env.SKILLOSUSERGUIDE_API_KEY || process.env.GEMINI_API_KEY;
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

export async function askUserGuideAssistant(
  req: UserGuideRequest
): Promise<UserGuideResponse> {
  const apiKey = getGeminiApiKey();
  const trimmedQuery = req.query.trim().slice(0, 1500);
  const channels = getSupportChannels().filter((c) => c.isAvailable);

  // 1. Direct "I'm stuck" / Human Support Escalation Handler
  if (isHumanSupportOrStuckIntent(trimmedQuery)) {
    const handoffText = formatSupportHandoffMessage({
      summary: "User requested human assistance or recovery support",
      affectedPage: req.pageContext?.path,
      affectedSkill: req.pageContext?.skillName,
      timestamp: new Date().toISOString(),
    });

    return {
      answer:
        "I'm here to help you get unstuck! If we can't solve it immediately from here, our team is directly available on WhatsApp, Email, Instagram, and Reddit.",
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
          label: "Open Quick Start Guide (Zero Setup)",
          targetUrl: "/start",
        },
        {
          id: "act_contact_human",
          type: "support_escalate",
          label: "Contact Human Support Team",
          targetUrl: channels[0]?.actionUrl || "mailto:support@founderskillos.xyz",
        },
      ],
      supportHandoff: {
        summary: "User requested human recovery assistance",
        channels,
        handoffText,
      },
    };
  }

  // 2. Offline Mode (when API key is not configured)
  if (!apiKey) {
    return {
      answer:
        "The SkillOS Guide is currently operating in offline help mode. You can use any of our 53 domain specialists immediately without any setup: open the Quick Start guide (/start), pick your goal, copy the expert blueprint, and paste it directly into your AI assistant.",
      epistemicStatus: "verified_knowledge",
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
          label: "Open Quick Start Guide",
          targetUrl: "/start",
        },
        {
          id: "act_offline_marketplace",
          type: "link",
          label: "Browse 53 Specialists",
          targetUrl: "/marketplace",
        },
      ],
    };
  }

  // 3. Grounding & Safe Knowledge Retrieval
  const [matchedSkills, healthInfo] = await Promise.all([
    findMatchingSkills(trimmedQuery, 3).catch(() => [] as SkillSummaryResult[]),
    getPlatformHealthOverview().catch(() => null),
  ]);

  let contextualData = "";
  if (matchedSkills.length > 0) {
    contextualData += `\n<verified_matching_skills>\n` +
      matchedSkills
        .map(
          (s) =>
            `- ${s.displayName} (${s.skillName}): Domain=${s.domain}, Tier=${s.tier}. Summary: ${s.description}`
        )
        .join("\n") +
      `\n</verified_matching_skills>\n`;
  }

  if (healthInfo) {
    contextualData += `\n<verified_platform_status>\nStatus: ${healthInfo.status}, Canonical Skills: ${healthInfo.skillsAvailable}, Spec: ${healthInfo.registryVersion}\n</verified_platform_status>\n`;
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

  const maxAttempts = candidateModels.length * 2;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const currentModel = candidateModels[attempt % candidateModels.length];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:generateContent?key=${apiKey}`;

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12_000),
      });

      if ((res.status === 503 || res.status === 429) && attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        continue;
      }

      const data = (await res.json()) as {
        error?: { code?: number; message?: string };
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };

      if (!res.ok || data.error) {
        if ((data.error?.code === 503 || data.error?.code === 429) && attempt < maxAttempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          continue;
        }
        console.warn(`[UserGuideAssistant] Candidate '${currentModel}' unavailable (${res.status}), trying next model...`);
        continue;
      }

      let text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";

      // Secret containment guarantee: scrub any accidental credential exposure
      if (apiKey && text.includes(apiKey)) {
        text = text.replaceAll(apiKey, "[REDACTED_CREDENTIAL]");
      }

      if (text) {
        // Generate context-aware action cards
        const actions: AssistantActionCard[] = [];
        if (matchedSkills.length > 0) {
          actions.push({
            id: `act_view_${matchedSkills[0].skillName}`,
            type: "link",
            label: `Open ${matchedSkills[0].displayName}`,
            targetUrl: matchedSkills[0].url,
          });
        }
        actions.push({
          id: "act_quick_start",
          type: "link",
          label: "Quick Start Guide (No Setup)",
          targetUrl: "/start",
        });

        const dynamicSuggestions = [
          "How do I paste this into my AI?",
          "Can I use this on my phone?",
          "I'm stuck — can a human help me?",
        ];

        return {
          answer: text,
          suggestions: dynamicSuggestions,
          actions,
          epistemicStatus: matchedSkills.length > 0 ? "found_in_registry" : "verified_knowledge",
          operational: true,
        };
      }
    } catch {
      continue;
    }
  }

  // Multi-provider fallback: if Gemini candidates fail, attempt getModelAdapter()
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
        return {
          answer: adapterRes.content,
          epistemicStatus: matchedSkills.length > 0 ? "found_in_registry" : "verified_knowledge",
          suggestions: [
            "Open Quick Start guide",
            "Browse all 53 specialists",
            "How do I use a skill with my AI?",
          ],
          actions: [
            {
              id: "act_quick_start",
              type: "link",
              label: "Quick Start Guide",
              targetUrl: "/start",
            },
          ],
          operational: true,
        };
      }
    }
  } catch (adapterErr) {
    console.warn("[UserGuideAssistant] Multi-provider fallback failed:", adapterErr instanceof Error ? adapterErr.message : "unknown");
  }

  // Graceful offline fallback
  return {
    answer:
      "I ran into a temporary network delay, but you can get started right away: open the Quick Start guide (/start) or click 'Use with your AI' on any skill detail page to copy the expert instructions directly into your assistant.",
    epistemicStatus: "unverified",
    suggestions: [
      "Open Quick Start guide",
      "Browse all 53 specialists",
      "Contact human support",
    ],
    actions: [
      {
        id: "act_fallback_start",
        type: "link",
        label: "Open Quick Start Guide",
        targetUrl: "/start",
      },
    ],
    operational: false,
  };
}
