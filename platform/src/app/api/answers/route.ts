import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { answerQuestion } from "@/lib/answer-service";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, createRateLimitExceededResponse, getRateLimitHeaders } from "@/lib/rate-limit";

const ANSWER_REQUEST_LIMIT_PER_MINUTE = 8;
const ANSWER_REQUEST_WINDOW_MS = 60_000;
const MAX_ANSWER_QUESTION_LENGTH = 1_500;
const MAX_ANSWER_REQUEST_BYTES = MAX_ANSWER_QUESTION_LENGTH * 4 + 512;

type ParsedRequestBody =
  | { status: "ok"; body: unknown }
  | { status: "invalid" }
  | { status: "too_large" };

async function readBoundedJsonBody(request: NextRequest): Promise<ParsedRequestBody> {
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const parsedLength = Number(contentLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) return { status: "invalid" };
    if (parsedLength > MAX_ANSWER_REQUEST_BYTES) return { status: "too_large" };
  }

  if (!request.body) return { status: "invalid" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      byteLength += chunk.value.byteLength;
      if (byteLength > MAX_ANSWER_REQUEST_BYTES) {
        await reader.cancel();
        return { status: "too_large" };
      }
      chunks.push(chunk.value);
    }
  } catch {
    return { status: "invalid" };
  } finally {
    reader.releaseLock();
  }

  const bodyBytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { status: "ok", body: JSON.parse(new TextDecoder().decode(bodyBytes)) as unknown };
  } catch {
    return { status: "invalid" };
  }
}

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
  question: z.string().trim().min(8).max(MAX_ANSWER_QUESTION_LENGTH)
    .refine((question) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(question), "Question contains unsupported control characters."),
  industry: z.enum(VALID_INDUSTRIES).optional(),
});

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in before using Answer Studio.", code: "UNAUTHORIZED" }, { status: 401 });
  }

  const rateLimit = checkRateLimit(`answer-studio:${session.user.id}`, {
    limit: ANSWER_REQUEST_LIMIT_PER_MINUTE,
    windowMs: ANSWER_REQUEST_WINDOW_MS,
  });
  if (!rateLimit.success) return createRateLimitExceededResponse(rateLimit);

  const requestBody = await readBoundedJsonBody(request);
  if (requestBody.status === "too_large") {
    return NextResponse.json({ error: "The request body is too large.", code: "REQUEST_TOO_LARGE" }, { status: 413 });
  }
  if (requestBody.status === "invalid") {
    return NextResponse.json({ error: "Send a valid JSON request body.", code: "INVALID_JSON" }, { status: 400 });
  }
  const parsed = schema.safeParse(requestBody.body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a question with at least eight characters.", code: "INVALID_REQUEST" },
      { status: 400 }
    );
  }

  if (!process.env.TAVILY_API_KEY) {
    return NextResponse.json(
      { error: "Research provider not configured", code: "PROVIDER_UNAVAILABLE" },
      { status: 503 }
    );
  }

  try {
    const answer = await answerQuestion(parsed.data.question, parsed.data.industry);
    let answerHistorySaved = true;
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
    } catch (error) {
      answerHistorySaved = false;
      console.error("[SkillOS Labs Inc Answers] history save failed", error instanceof Error ? error.name : "unknown");
    }
    return NextResponse.json(
      { answer, answerHistorySaved },
      { headers: { ...getRateLimitHeaders(rateLimit), "Cache-Control": "no-store" } },
    );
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
