/**
 * POST /api/studio/extract
 *
 * Extracts a structured 13-component SDS skill draft from a freeform conversation
 * transcript. If OPENAI_API_KEY or ANTHROPIC_API_KEY is set in env, calls the
 * real LLM API for high-quality extraction. Otherwise falls back to a
 * structured template extractor that parses the transcript heuristically.
 *
 * Both paths return the same JSON shape so the UI is provider-agnostic.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
  extraction_method: "llm" | "template";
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
    "validation_record": "3 test cases with prompts and results"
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

// ── Template extraction (heuristic fallback) ──────────────────────────────────

function extractWithTemplate(transcript: string, skillHint: string): SDSDraft {
  // Derive a skill name from the hint or first meaningful words of the transcript
  const rawName = skillHint.trim() || transcript.split("\n")[0].trim();
  const skill_name = rawName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 48) || "new_skill";

  const display_name = skill_name
    .split("_")
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

  // Extract sentences for seeding components
  const sentences = transcript
    .split(/[.!?\n]+/)
    .map(s => s.trim())
    .filter(s => s.length > 20)
    .slice(0, 80);

  const summary = sentences.slice(0, 3).join(" ");

  const draft: SDSDraft = {
    skill_name,
    display_name,
    tier: 1,
    domain: "Software Engineering",
    description: summary || `${display_name} skill extracted from conversation transcript.`,
    components: {
      metadata: `\`\`\`yaml
skill_name:    ${skill_name}
display_name:  ${display_name}
version:       1.0.0
tier:          1
domain:        Software Engineering
status:        draft
temperature:   balanced
access_level:  ordinary
\`\`\``,
      professional_identity: `I am a ${display_name} — [Complete this section: describe your professional identity, years of experience, core expertise, and confidence calibration thresholds.]\n\nExtracted context:\n${sentences.slice(0, 5).join(" ")}`,
      knowledge_taxonomy: `### Core Concepts [CORE]\n[Extract and structure the main topics covered in the conversation.]\n\n${sentences.slice(5, 20).map((s, i) => `- ${s}`).join("\n")}`,
      capability_boundaries: `### In Scope\n[List what this skill covers]\n\n### Out of Scope\n[List what to route elsewhere]\n\n### Routing Table\n\`\`\`yaml\nescalate_to:\n  [skill_name]: "[when to escalate]"\n\`\`\``,
      decision_engine: `**Phase 1 — Ethics:** [Describe ethics pre-check]\n\n**Phase 2 — Classification:** [How to classify incoming requests]\n\n**Phase 3 — Assess:** [What to assess before generating]\n\n**Phase 4 — Generate:** [What to produce]`,
      constraint_matrix: `| Concern | Approach |\n|---------|----------|\n| Performance | [Define standard] |\n| Safety | [Define standard] |\n| Security | [Define standard] |\n| Global | [Define standard] |\n| Reversibility | [Define standard] |`,
      failure_modes: Array.from({ length: 15 }, (_, i) =>
        `${i + 1}. **[Failure mode ${i + 1}]** — [Describe what breaks and why]. Fix: [specific fix].`
      ).join("\n"),
      quality_gates: Array.from({ length: 8 }, (_, i) =>
        `- [ ] [Quality gate ${i + 1}]`
      ).join("\n"),
      output_templates: `### Mode 1: [Primary Output Type]\n\`\`\`\n[Template structure]\n\`\`\`\n\n### Mode 2: [Secondary Output Type]\n\`\`\`\n[Template structure]\n\`\`\`\n\n### Mode 3: [Edge Case Output]\n\`\`\`\n[Template structure]\n\`\`\``,
      ethical_constraints: `[List non-negotiable ethical rules for this skill domain. Include manipulation prevention, transparency requirements, and harm surface considerations.]`,
      safety_layer: `- **Reversibility:** [Classify: LOW/MEDIUM/HIGH/CRITICAL] — [Reason]\n- **Blast radius:** [Describe scope of failure]\n- **Data minimalism:** [What data to avoid collecting]\n- **Dependency safety:** [Risk from external dependencies]`,
      collaboration_contract: `\`\`\`yaml\nreceives_from:\n  [parent_skill]:\n    type: "[input type]"\n    format: "[format]"\n\noutputs_to:\n  [child_skill]:\n    type: "[output type]"\n    format: "[format]"\n\nportability: |\n  Activates on: Claude, ChatGPT, Gemini, Cursor, any MCP host.\n\`\`\``,
      validation_record: `\`\`\`yaml\nvalidation_date: ${new Date().toISOString().split("T")[0]}\nmodel_used:      [model name]\nmodel_tier:      1\nsds_compliance:  0/13\n\ntest_1_simple:\n  prompt: "[Simple test prompt]"\n  result: PENDING\n  notes: ""\n\ntest_2_ambiguous:\n  prompt: "[Ambiguous test prompt]"\n  result: PENDING\n  notes: ""\n\ntest_3_edge_case:\n  prompt: "[Edge case prompt]"\n  result: PENDING\n  notes: ""\n\`\`\``,
    },
    completeness_pct: 15, // All sections are stubs — user must complete
    missing_components: [
      "professional_identity (stub — fill in)",
      "knowledge_taxonomy (stub — fill in)",
      "capability_boundaries (stub — fill in)",
      "decision_engine (stub — fill in)",
      "constraint_matrix (stub — fill in)",
      "failure_modes (all 15 needed — stubs only)",
      "quality_gates (stubs — fill in)",
      "output_templates (stubs — fill in)",
      "ethical_constraints (stub — fill in)",
      "safety_layer (stub — fill in)",
      "collaboration_contract (stub — fill in)",
      "validation_record (tests not run)",
    ],
    extraction_method: "template",
  };

  return draft;
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { transcript?: string; skill_hint?: string };
  try {
    body = await req.json() as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const transcript = (body.transcript ?? "").trim();
  const skillHint  = (body.skill_hint ?? "").trim();

  if (!transcript) {
    return NextResponse.json({ error: "transcript is required" }, { status: 400 });
  }

  let draft: SDSDraft;
  let provider: "openai" | "anthropic" | "template" = "template";

  try {
    if (process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY) {
      draft = await extractWithLLM(transcript, skillHint);
      provider = process.env.OPENAI_API_KEY ? "openai" : "anthropic";
    } else {
      draft = extractWithTemplate(transcript, skillHint);
    }
  } catch (err) {
    // LLM call failed — fall back to template
    process.stderr.write(`[Studio Extract] LLM failed, falling back to template: ${err}\n`);
    draft = extractWithTemplate(transcript, skillHint);
  }

  // Persist a SkillRecording entry for audit / iterative editing
  try {
    await prisma.skillRecording.create({
      data: {
        userId:    session.user.id,
        title:     draft.display_name,
        domain:    draft.domain,
        status:    "draft",
        transcript: JSON.stringify([{ role: "system", content: transcript.slice(0, 8000) }]),
        extractedAt: new Date(),
      },
    });
  } catch (dbErr) {
    // Non-fatal — return the draft even if persistence fails
    process.stderr.write(`[Studio Extract] DB persist failed: ${dbErr}\n`);
  }

  return NextResponse.json({
    success: true,
    provider,
    draft,
    note: provider === "template"
      ? "Extracted using template mode. Add OPENAI_API_KEY or ANTHROPIC_API_KEY to .env.local for AI-powered extraction."
      : `Extracted using ${provider} API.`,
  });
}
