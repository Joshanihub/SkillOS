import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import {
  ASSISTANT_FEEDBACK_RETENTION_MS,
  AssistantFeedbackStorageError,
  getAssistantFeedbackSummary,
  recordAssistantFeedback,
} from "./assistant-feedback";

type FeedbackDelegate = {
  upsert: (...args: unknown[]) => Promise<unknown>;
  count: (...args: unknown[]) => Promise<number>;
  groupBy: (...args: unknown[]) => Promise<Array<{ rating: string; _count: { _all: number } }>>;
  findMany: (...args: unknown[]) => Promise<Array<{
    id: string;
    source: string;
    rating: string;
    reasonCategory: string | null;
    userComment: string | null;
    currentPath: string | null;
    createdAt: Date;
  }>>;
};

const feedbackDelegate = prisma.assistantFeedback as unknown as FeedbackDelegate;

test("feedback writes are idempotent and expire after the declared retention period", async () => {
  const originalUpsert = feedbackDelegate.upsert;
  const now = new Date("2026-10-24T12:00:00.000Z");
  let upsertArgs: Record<string, unknown> | null = null;
  feedbackDelegate.upsert = async (args: unknown) => {
    upsertArgs = args as Record<string, unknown>;
    return { id: "feedback-row-1" };
  };

  try {
    const saved = await recordAssistantFeedback({
      source: "user_guide",
      feedbackKey: "feedback-key-1",
      rating: "unhelpful",
      userComment: "  Needs a clearer example  ",
      messageQuery: "  short answer excerpt  ",
      currentPath: "/guide",
    }, now);

    assert.deepEqual(saved, { success: true, id: "feedback-row-1" });
    assert.ok(upsertArgs);
    const upsert = upsertArgs as {
      where: { source_feedbackKey: { source: string; feedbackKey: string } };
      create: { userComment: string; messageQuery: string; expiresAt: Date };
      update: Record<string, unknown>;
    };
    assert.deepEqual(upsert.where.source_feedbackKey, { source: "user_guide", feedbackKey: "feedback-key-1" });
    assert.equal(upsert.create.userComment, "Needs a clearer example");
    assert.equal(upsert.create.messageQuery, "short answer excerpt");
    assert.equal(upsert.create.expiresAt.getTime(), now.getTime() + ASSISTANT_FEEDBACK_RETENTION_MS);
    assert.equal("sessionId" in upsert.create, false);
    assert.equal("userAgent" in upsert.create, false);
    assert.equal("messageIndex" in upsert.create, false);
  } finally {
    feedbackDelegate.upsert = originalUpsert;
  }
});

test("feedback summary counts all retained rows while bounding recent results", async () => {
  const originalCount = feedbackDelegate.count;
  const originalGroupBy = feedbackDelegate.groupBy;
  const originalFindMany = feedbackDelegate.findMany;
  let observedTake: number | undefined;
  feedbackDelegate.count = async () => 12;
  feedbackDelegate.groupBy = async () => [
    { rating: "helpful", _count: { _all: 4 } },
    { rating: "positive", _count: { _all: 3 } },
    { rating: "unhelpful", _count: { _all: 2 } },
    { rating: "negative", _count: { _all: 3 } },
  ];
  feedbackDelegate.findMany = async (args: unknown) => {
    observedTake = (args as { take: number }).take;
    return [{
      id: "feedback-row-1",
      source: "skillos_assistant",
      rating: "positive",
      reasonCategory: null,
      userComment: null,
      currentPath: null,
      createdAt: new Date("2026-10-24T11:00:00.000Z"),
    }];
  };

  try {
    const summary = await getAssistantFeedbackSummary(Number.NaN);
    assert.equal(observedTake, 10);
    assert.deepEqual(summary, {
      total: 12,
      helpful: 7,
      unhelpful: 5,
      recent: [{
        id: "feedback-row-1",
        source: "skillos_assistant",
        rating: "positive",
        reasonCategory: null,
        userComment: null,
        currentPath: null,
        timestamp: "2026-10-24T11:00:00.000Z",
      }],
    });
  } finally {
    feedbackDelegate.count = originalCount;
    feedbackDelegate.groupBy = originalGroupBy;
    feedbackDelegate.findMany = originalFindMany;
  }
});

test("feedback persistence failures return one safe typed error", async () => {
  const originalUpsert = feedbackDelegate.upsert;
  feedbackDelegate.upsert = async () => { throw new Error("database connection detail must not escape"); };

  try {
    await assert.rejects(
      recordAssistantFeedback({
        source: "skillos_assistant",
        feedbackKey: "feedback-key-2",
        userId: "owner-1",
        rating: "negative",
      }),
      (error: unknown) => error instanceof AssistantFeedbackStorageError &&
        error.message === "Assistant feedback could not be saved or loaded.",
    );
  } finally {
    feedbackDelegate.upsert = originalUpsert;
  }
});
