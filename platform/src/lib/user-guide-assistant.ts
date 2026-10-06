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

export interface UserGuideResponse {
  answer: string;
  suggestions: string[];
  operational: boolean;
}

const SYSTEM_PROMPT = `You are the SkillOS Friendly Guide Assistant.
Your goal is to help users—especially non-technical people who use ChatGPT, Claude, or work applications—get the most out of SkillOS with zero friction.

Key facts about SkillOS to explain simply:
1. What SkillOS does: It gives AI models (like ChatGPT and Claude) expert playbooks and checklists written by industry specialists (legal, finance, security, engineering, research).
2. How to use it with ChatGPT:
   - Go to Quick Start (/start) or the Marketplace (/marketplace).
   - Find the specialist you need (e.g. Legal Specialist, Data Analyst, Software Architect).
   - Click "Use with ChatGPT" to copy the expert instructions.
   - Open ChatGPT, paste the instructions, and ask your question. No API keys, code, or technical configuration required.
3. Answer Studio (/answers): A place to ask questions and receive research backed by real evidence sources and receipts.
4. For Developers & Teams: MCP servers and API keys are available under "Connect IDE" (/connect-ide) and Dashboard (/dashboard) for Cursor, Claude Desktop, or custom pipelines, but normal users do NOT need them.
5. If something fails: Explain in the pattern "What happened → Why it happened → What to do next".

Guidelines for your answers:
- Be clear, concise, warm, and practical.
- Keep answers under 3-4 short paragraphs or easy bullet points.
- If someone asks how to do something, provide exact 1-2-3 steps.
- Do NOT use technical jargon (like "MCP endpoints", "AST validation", "Ed25519 signatures", "REST handlers") unless the user explicitly asks about developer architecture.
- Always include 2-3 helpful next step suggestions.`;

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

export async function askUserGuideAssistant(
  req: UserGuideRequest
): Promise<UserGuideResponse> {
  const apiKey = getGeminiApiKey();

  if (!apiKey) {
    return {
      answer:
        "The SkillOS Guide is currently in offline help mode. You can still use any skill immediately by visiting the Quick Start page (/start) or browsing specialists in the Marketplace (/marketplace) and clicking 'Use with ChatGPT'.",
      suggestions: [
        "How do I use a skill in ChatGPT?",
        "Where can I find specialists?",
        "What is Answer Studio?",
      ],
      operational: false,
    };
  }

  const model = process.env.GEMINI_DEFAULT_MODEL || "gemini-3.8-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  // Assemble conversation history safely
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

  let userPrompt = req.query.trim().slice(0, 1500);
  if (req.pageContext?.skillName) {
    userPrompt = `[Context: User is viewing skill "${req.pageContext.skillName}" on page "${req.pageContext.path ?? ""}"]\n\n${userPrompt}`;
  }

  formattedContents.push({
    role: "user",
    parts: [{ text: userPrompt }],
  });

  const payload = {
    contents: formattedContents,
    systemInstruction: {
      parts: [{ text: SYSTEM_PROMPT }],
    },
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 1024,
    },
  };

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30_000),
      });

      if ((res.status === 503 || res.status === 429) && attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 800));
        continue;
      }

      const data = (await res.json()) as {
        error?: { code?: number; message?: string };
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };

      if (!res.ok || data.error) {
        if ((data.error?.code === 503 || data.error?.code === 429) && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 800));
          continue;
        }
        console.warn("[UserGuideAssistant] Gemini API returned error status:", res.status);
        return {
          answer:
            "I had a momentary connection hiccup, but here is what you need to know: you can use any SkillOS specialist by opening the Quick Start guide (/start) or clicking 'Use with your AI' on any skill detail page.",
          suggestions: [
            "Open Quick Start guide",
            "Browse all 53 specialists",
            "Copy diagnostic info for support",
          ],
          operational: false,
        };
      }

      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) {
        return {
          answer:
            "SkillOS helps you apply expert guidelines to your AI workflows. Visit /start to pick a goal and get started in under 60 seconds.",
          suggestions: ["Take me to Quick Start", "Browse Marketplace"],
          operational: true,
        };
      }

      const suggestions = [
        "How do I paste this into my AI?",
        "Can I use this on my phone?",
        "What specialists are available?",
      ];

      return {
        answer: text,
        suggestions,
        operational: true,
      };
    } catch (error) {
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 800));
        continue;
      }
      console.warn("[UserGuideAssistant] Failed to connect to Gemini API:", error instanceof Error ? error.name : "unknown");
      return {
        answer:
          "I'm temporarily having trouble reaching the assistant network. In the meantime, you can explore specialists at /marketplace or test your questions in Answer Studio at /answers.",
        suggestions: ["Open Quick Start", "Browse Marketplace", "Contact Support"],
        operational: false,
      };
    }
  }

  return {
    answer:
      "SkillOS helps you get better results from AI. Visit /start to pick a goal and get started in under 60 seconds.",
    suggestions: ["Open Quick Start", "Browse Marketplace"],
    operational: false,
  };
}
