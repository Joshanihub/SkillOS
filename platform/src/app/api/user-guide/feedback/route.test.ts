import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { _resetRateLimiter } from "@/lib/rate-limit";
import { POST } from "./route";

type FeedbackDelegate = { upsert: (...args: unknown[]) => Promise<unknown> };
const feedbackDelegate = prisma.assistantFeedback as unknown as FeedbackDelegate;

function feedbackRequest(body: string): NextRequest {
  return new NextRequest("http://localhost:3000/api/user-guide/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

test("user guide feedback rejects invalid JSON and oversized fields without writing", async () => {
  const originalUpsert = feedbackDelegate.upsert;
  let writeCount = 0;
  feedbackDelegate.upsert = async () => { writeCount += 1; return { id: "feedback-row" }; };
  _resetRateLimiter();

  try {
    const invalidJson = await POST(feedbackRequest("{"));
    assert.equal(invalidJson.status, 400);
    assert.equal((await invalidJson.json()).code, "INVALID_JSON");

    const oversized = await POST(feedbackRequest(JSON.stringify({ rating: "helpful", userComment: "x".repeat(1001) })));
    assert.equal(oversized.status, 400);
    assert.equal(writeCount, 0);
  } finally {
    feedbackDelegate.upsert = originalUpsert;
    _resetRateLimiter();
  }
});

test("user guide feedback confirms only a successful database write", async () => {
  const originalUpsert = feedbackDelegate.upsert;
  let receivedCreate: Record<string, unknown> | null = null;
  feedbackDelegate.upsert = async (args: unknown) => {
    receivedCreate = (args as { create: Record<string, unknown> }).create;
    return { id: "feedback-row-2" };
  };
  _resetRateLimiter();

  try {
    const response = await POST(feedbackRequest(JSON.stringify({
      feedbackKey: "feedback-key-2",
      rating: "helpful",
      messageQuery: "short response excerpt",
      currentPath: "/marketplace",
    })));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, id: "feedback-row-2" });
    assert.ok(receivedCreate);
    assert.equal((receivedCreate as Record<string, unknown>).feedbackKey, "feedback-key-2");
    assert.ok(response.headers.get("x-ratelimit-limit"));
  } finally {
    feedbackDelegate.upsert = originalUpsert;
    _resetRateLimiter();
  }
});

test("user guide feedback reports database outage as a retryable unavailable response", async () => {
  const originalUpsert = feedbackDelegate.upsert;
  feedbackDelegate.upsert = async () => { throw new Error("private database detail"); };
  _resetRateLimiter();

  try {
    const response = await POST(feedbackRequest(JSON.stringify({ rating: "unhelpful" })));
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, "FEEDBACK_STORAGE_UNAVAILABLE");
    assert.doesNotMatch(JSON.stringify(body), /private database detail/);
  } finally {
    feedbackDelegate.upsert = originalUpsert;
    _resetRateLimiter();
  }
});

test("user guide feedback rate-limits persistent writes", async () => {
  const originalUpsert = feedbackDelegate.upsert;
  let writeCount = 0;
  feedbackDelegate.upsert = async () => {
    writeCount += 1;
    return { id: `feedback-row-${writeCount}` };
  };
  _resetRateLimiter();

  try {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const response = await POST(feedbackRequest(JSON.stringify({ rating: "helpful" })));
      assert.equal(response.status, 200);
    }
    const limited = await POST(feedbackRequest(JSON.stringify({ rating: "helpful" })));
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).code, "RATE_LIMITED");
    assert.equal(writeCount, 20);
  } finally {
    feedbackDelegate.upsert = originalUpsert;
    _resetRateLimiter();
  }
});
