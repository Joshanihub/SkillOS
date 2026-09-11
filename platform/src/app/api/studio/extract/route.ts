/**
 * POST /api/studio/extract
 *
 * Extracts a structured 13-component SDS skill draft from a freeform conversation
 * transcript using a configured AI provider. It fails closed when no provider
 * is available rather than presenting placeholder text as an extracted skill.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface SDSDraft {
  skill_name:    string;
  display_name:  string;
  tier:          number;
  domain:        string;
  description:   string;
  components: {
    metadata:              string;
    professional_identity: string;
    knowledge_taxonomy:    string;
    capability_boundaries: string;
    decision_engine:       string;
    constraint_matrix:     string;
    failure_modes:         string;
    quality_gates:         string;
    output_templates:      string;
    ethical_constraints:   string;
    safety_layer:          string;
    collaboration_contract:string;
    validation_record:     string;
  };
  completeness_pct: number;
  missing_components: string[];
  extraction_method: "llm";
}

// ── LLM extraction (when API key available) ───────────────────────────────────

async function extractWithLLM(transcript: string, skillHint: string): Promise<SDSDraft> {
  const SYSTEM_PROMPT = `You are an expert at converting AI conversation transcripts into structured SkillOS Skill Definition Standard (SDS) documents.

Extract all 13 SDS components from the transcript below and return a JSON object matching this exact schema:
{
  "skill_name": "snake_case_name",
  "display_name": "Human Readable Name",
  "tier": 0-4,
  "domain": "primary domain",
  "description": "one paragraph description",
  "components": {
    "metadata": "YAML frontmatter block",
    "professional_identity": "first-person identity text",
    "knowledge_taxonomy": "structured knowledge breakdown",
    "capability_boundaries": "in-scope / out-of-scope / routing table",
    "decision_engine": "4-phase decision process",
    "constraint_matrix": "table of constraints",
    "failure_modes": "exactly 15 numbered failure modes",
    "quality_gates": "checklist items",
    "output_templates": "3+ output mode templates",
    "ethical_constraints": "ethics rules",
    "safety_layer": "reversibility / blast radius",
    "collaboration_contract": "yaml receives_from / outputs_to",
    "validation_record": "3 proposed test cases with prompts and PENDING results; no test result may be claimed as executed"
  },
  "completeness_pct": 0-100,
  "missing_components": ["list of missing components"]
}

Return ONLY the JSON object. No markdown, no explanation.`;

  const userMessage = `Skill hint: "${skillHint}"\n\nTranscript:\n${transcript.slice(0, 12000)}`;

  // Try OpenAI first, then Anthropic
  if (process.env.OPENAI_API_KEY) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-4o",
        messages: [
          { role: "system",    content: SYSTEM_PROMPT },
          { role: "user",      content: userMessage },
        ],
        temperature: 0.2,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) throw new Error(`OpenAI API error: ${res.status}`);
    const data = await res.json() as { choices: { message: { content: string } }[] };
    const parsed = JSON.parse(data.choices[0].message.content) as SDSDraft;
    parsed.extraction_method = "llm";
    return parsed;
  }

  if (process.env.ANTHROPIC_API_KEY) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-opus-4-5",
        max_tokens: 4096,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: userMessage }],
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) throw new Error(`Anthropic API error: ${res.status}`);
    const data = await res.json() as { content: { type: string; text: string }[] };
    const text = data.content.find(b => b.type === "text")?.text ?? "{}";
    const parsed = JSON.parse(text) as SDSDraft;
    parsed.extraction_method = "llm";
    return parsed;
  }

  throw new Error("no_llm_key");
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  let body: { sessionId?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return errorResponse(400, "Invalid JSON body", "INVALID_JSON");
  }

  const sessionId = body.sessionId?.trim();
  if (!sessionId) {
    return errorResponse(400, "sessionId is required", "MISSING_SESSION_ID");
  }

  const recording = await prisma.skillRecording.findUnique({
    where: { id: sessionId },
    select: { id: true, userId: true, transcript: true },
  });
  if (!recording || recording.userId !== session.user.id) {
    return errorResponse(404, "Recording not found", "NOT_FOUND");
  }

  let transcript: string;
  try {
    const messages = JSON.parse(recording.transcript) as Array<{ role?: unknown; content?: unknown }>;
    const validMessages = messages.filter(
      (message): message is { role: string; content: string } =>
        typeof message.role === "string" && typeof message.content === "string"
    );
    transcript = validMessages
      .map((message) => `${message.role.toUpperCase()}: ${message.content}`)
      .join("\n\n")
      .trim();
  } catch {
    return errorResponse(409, "Recording transcript is invalid", "INVALID_TRANSCRIPT");
  }
  if (!transcript) {
    return errorResponse(400, "Record at least one response before extraction", "EMPTY_TRANSCRIPT");
  }

  if (!process.env.OPENAI_API_KEY && !process.env.ANTHROPIC_API_KEY) {
    return errorResponse(
      503,
      "Skill Studio extraction requires a configured AI provider. Add OPENAI_API_KEY or ANTHROPIC_API_KEY before generating a draft.",
      "PROVIDER_NOT_CONFIGURED"
    );
  }

  let draft: SDSDraft;
  let provider: "openai" | "anthropic";
  try {
    draft = await extractWithLLM(transcript, "");
    provider = process.env.OPENAI_API_KEY ? "openai" : "anthropic";
  } catch (error) {
    console.error("[studio] AI extraction failed.", error);
    return errorResponse(
      502,
      "Skill Studio could not generate a draft from the configured AI provider. Check the provider configuration and try again.",
      "EXTRACTION_FAILED"
    );
  }

  try {
    await prisma.skillRecording.update({
      where: { id: recording.id },
      data: {
        title: draft.display_name,
        domain: draft.domain,
        status: "draft",
        extractedAt: new Date(),
      },
    });
  } catch (error) {
    console.error("[studio] Could not mark the recording as extracted.", error);
    return errorResponse(
      503,
      "The draft was generated but could not be attached to its recording.",
      "STORAGE_UNAVAILABLE"
    );
  }

  return NextResponse.json({
    success: true,
    provider,
    draft,
    note: `Extracted using ${provider} API. Review all 13 SDS components before submission.`,
  });
}
