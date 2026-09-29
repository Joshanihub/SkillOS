import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { answerQuestion } from "@/lib/answer-service";
import { prisma } from "@/lib/prisma";

export const VALID_INDUSTRIES = [
  "Healthcare",
  "Finance",
  "Fintech",
  "Legal",
  "Cybersecurity",
  "Agriculture",
  "Education",
  "Manufacturing",
  "Logistics",
  "Energy",
  "Real Estate",
  "Government",
  "Retail",
  "Media",
  "Technology",
  "Architecture",
] as const;

const schema = z.object({
  question: z.string().trim().min(8).max(1_500),
  industry: z.enum(VALID_INDUSTRIES).optional(),
});

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a question with at least eight characters.", code: "INVALID_REQUEST" },
      { status: 400 }
    );
  }

  if (!process.env.TAVILY_API_KEY && process.env.SKILLOS_DEMO_MODE !== "true") {
    return NextResponse.json(
      { error: "Research provider not configured", code: "PROVIDER_UNAVAILABLE" },
      { status: 503 }
    );
  }

  try {
    const answer = await answerQuestion(parsed.data.question, parsed.data.industry);
    const session = await auth();
    if (session?.user?.id) {
      try {
        await prisma.answerRecord.create({
          data: {
            userId: session.user.id,
            question: answer.question,
            industry: answer.industry,
            what: answer.what,
            why: answer.why,
            when: answer.when,
            how: answer.how,
            confidence: answer.confidence,
            limitations: JSON.stringify(answer.limitations),
            requiresCaution: answer.requiresCaution,
            evidence: {
              create: answer.evidence.map((item) => ({
                title: item.title,
                url: item.url,
                snippet: item.snippet,
                score: item.score,
                publishedAt: item.publishedAt ? new Date(item.publishedAt) : null,
                retrievedAt: new Date(item.retrievedAt),
              })),
            },
            claims: {
              create: answer.claims.map((claim) => ({
                content: claim.content,
                status: claim.status,
                evidenceIndexes: JSON.stringify(claim.evidenceIndexes),
              })),
            },
          },
        });
      } catch {
        console.error("[SkillOS Labs Inc Answers] Answer history storage is unavailable.\n");
      }
    }
    return NextResponse.json({ answer });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to generate a grounded answer.";
    if (message.includes("TAVILY_API_KEY") || message === "PROVIDER_UNAVAILABLE") {
      return NextResponse.json(
        { error: "Research provider not configured", code: "PROVIDER_UNAVAILABLE" },
        { status: 503 }
      );
    }
    if (message.startsWith("No research evidence")) {
      return NextResponse.json({ error: message, code: "NO_EVIDENCE" }, { status: 424 });
    }
    return NextResponse.json(
      { error: "Research could not retrieve evidence. No answer was generated.", code: "RESEARCH_FAILED" },
      { status: 502 }
    );
  }
}
