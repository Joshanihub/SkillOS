/**
 * POST /api/studio/sessions
 * Manages guided chat sessions for Skill Studio recording.
 * Creates a SkillRecording, appends messages, returns AI reply.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const EXTRACTION_TRIGGER_COUNT = 5; // After 5 user turns, suggest extraction

// Guided questions per turn
const GUIDED_QUESTIONS = [
  "What specific task should this skill help an AI model perform? Be precise — e.g. 'Review contract clauses for hidden liability risks' not just 'review contracts'.",
  "Walk me through how you'd approach that task step by step — exactly as you would explain it to a junior colleague on their first day.",
  "What are the most common mistakes or wrong approaches people take with this? What do you avoid?",
  "What does 'good output' look like for this task? What would make you say the result is excellent vs mediocre?",
  "Are there any regulatory, ethical, or safety constraints that must always apply? (e.g. always recommend legal review, never make financial predictions as fact)",
];

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { sessionId, message, messages } = await req.json();

  // Create or retrieve recording session
  let recording;
  if (sessionId) {
    recording = await prisma.skillRecording.findUnique({ where: { id: sessionId } });
    if (!recording || recording.userId !== session.user.id) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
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
  const currentMessages: Array<{ role: string; content: string }> = JSON.parse(recording.transcript || "[]");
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
    { role: "user",      content: message },
    { role: "assistant", content: reply   },
  ];

  await prisma.skillRecording.update({
    where: { id: recording.id },
    data: { transcript: JSON.stringify(updatedMessages) },
  });

  return NextResponse.json({
    sessionId:      recording.id,
    reply,
    readyToExtract: isLastTurn,
    turnCount:      userTurnCount + 1,
  });
}
