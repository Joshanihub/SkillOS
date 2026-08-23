import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { answerQuestion } from "@/lib/answer-service";
import { prisma } from "@/lib/prisma";

const schema = z.object({ question: z.string().trim().min(8).max(1_500), industry: z.string().trim().max(80).optional() });

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Provide a question with at least eight characters." }, { status: 400 });
  try {
    const answer = await answerQuestion(parsed.data.question, parsed.data.industry);
    const session = await auth();
    if (session?.user?.id) {
      await prisma.answerRecord.create({
        data: {
          userId: session.user.id, question: answer.question, industry: answer.industry, what: answer.what, why: answer.why, when: answer.when, how: answer.how,
          confidence: answer.confidence, limitations: JSON.stringify(answer.limitations), requiresCaution: answer.requiresCaution,
          evidence: { create: answer.evidence.map((item) => ({ title: item.title, url: item.url, snippet: item.snippet, score: item.score, publishedAt: item.publishedAt ? new Date(item.publishedAt) : null, retrievedAt: new Date(item.retrievedAt) })) },
          claims: { create: answer.claims.map((claim) => ({ content: claim.content, status: claim.status, evidenceIndexes: JSON.stringify(claim.evidenceIndexes) })) },
        },
      });
    }
    return NextResponse.json({ answer });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to generate a grounded answer.";
    return NextResponse.json({ error: message }, { status: message.includes("TAVILY_API_KEY") ? 503 : 502 });
  }
}
