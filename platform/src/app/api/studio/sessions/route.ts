/**
 * POST /api/studio/sessions
 * Manages guided chat sessions for Skill Studio recording.
 * Creates a SkillRecording, appends messages, returns AI reply.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const EXTRACTION_TRIGGER_COUNT = 5; // After 5 user turns, suggest extraction
const MAX_MESSAGE_CHARACTERS = 12_000;

// Guided questions per turn
const GUIDED_QUESTIONS = [
  "What specific task should this skill help an AI model perform? Be precise — e.g. 'Review contract clauses for hidden liability risks' not just 'review contracts'.",
  "Walk me through how you'd approach that task step by step — exactly as you would explain it to a junior colleague on their first day.",
  "What are the most common mistakes or wrong approaches people take with this? What do you avoid?",
  "What does 'good output' look like for this task? What would make you say the result is excellent vs mediocre?",
  "Are there any regulatory, ethical, or safety constraints that must always apply? (e.g. always recommend legal review, never make financial predictions as fact)",
];

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Authentication required", "UNAUTHORIZED");
  }

  let body: { sessionId?: unknown; message?: unknown };
  try {
    body = (await req.json()) as { sessionId?: unknown; message?: unknown };
  } catch {
    return errorResponse(400, "Invalid JSON body", "INVALID_JSON");
  }

  const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : undefined;
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return errorResponse(400, "A non-empty message is required", "EMPTY_MESSAGE");
  }
  if (message.length > MAX_MESSAGE_CHARACTERS) {
    return errorResponse(
      413,
      `Messages must be ${MAX_MESSAGE_CHARACTERS.toLocaleString()} characters or fewer`,
      "PAYLOAD_TOO_LARGE"
    );
  }

  // Create or retrieve recording session
  let recording;
  if (sessionId) {
    recording = await prisma.skillRecording.findUnique({ where: { id: sessionId } });
    if (!recording || recording.userId !== session.user.id) {
      return errorResponse(404, "Session not found", "NOT_FOUND");
    }
  } else {
    recording = await prisma.skillRecording.create({
      data: {
        userId: session.user.id,
        status: "draft",
        transcript: JSON.stringify([]),
      },
    });
  }

  // Count user turns
  let currentMessages: Array<{ role: string; content: string }>;
  try {
    const parsed = JSON.parse(recording.transcript || "[]") as unknown;
    if (!Array.isArray(parsed)) throw new Error("Transcript is not an array");
    currentMessages = parsed.filter(
      (entry): entry is { role: string; content: string } =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as { role?: unknown }).role === "string" &&
        typeof (entry as { content?: unknown }).content === "string"
    );
  } catch {
    return errorResponse(409, "Recording transcript is invalid", "INVALID_TRANSCRIPT");
  }
  const userTurnCount = currentMessages.filter((m) => m.role === "user").length;
  const isLastTurn = userTurnCount + 1 >= EXTRACTION_TRIGGER_COUNT;

  // Pick next guided question or wrap up
  const nextQuestion = isLastTurn
    ? "That's everything I need. I'll now extract the skill structure from our conversation. Ready?"
    : GUIDED_QUESTIONS[Math.min(userTurnCount, GUIDED_QUESTIONS.length - 1)];

  const reply = isLastTurn
    ? "Thank you — that's a rich demonstration. I have enough context to extract the full skill structure now.\n\n" + nextQuestion
    : `Got it. ${nextQuestion}`;

  // Append to transcript
  const updatedMessages = [
    ...currentMessages,
    { role: "user", content: message },
    { role: "assistant", content: reply },
  ];

  await prisma.skillRecording.update({
    where: { id: recording.id },
    data: { transcript: JSON.stringify(updatedMessages) },
  });

  return NextResponse.json({
    sessionId: recording.id,
    reply,
    readyToExtract: isLastTurn,
    turnCount: userTurnCount + 1,
  });
}
