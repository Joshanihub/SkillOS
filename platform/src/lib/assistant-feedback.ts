import "server-only";

import { prisma } from "@/lib/prisma";

export const ASSISTANT_FEEDBACK_RETENTION_DAYS = 90;
export const ASSISTANT_FEEDBACK_RETENTION_MS = ASSISTANT_FEEDBACK_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const ASSISTANT_FEEDBACK_RECENT_LIMIT = 10;

export type AssistantFeedbackSource = "user_guide" | "skillos_assistant";
export type AssistantFeedbackRating = "helpful" | "unhelpful" | "positive" | "negative";

export interface UserGuideFeedbackPayload {
  source: "user_guide";
  feedbackKey: string;
  rating: "helpful" | "unhelpful";
  reasonCategory?: string;
  userComment?: string;
  messageQuery?: string;
  currentPath?: string;
  userId?: string;
}

export interface SkillOSAssistantFeedbackPayload {
  source: "skillos_assistant";
  feedbackKey: string;
  userId: string;
  rating: "positive" | "negative";
  comment?: string;
}

export type AssistantFeedbackPayload = UserGuideFeedbackPayload | SkillOSAssistantFeedbackPayload;

export interface StoredFeedbackItem {
  id: string;
  source: AssistantFeedbackSource;
  rating: AssistantFeedbackRating;
  reasonCategory: string | null;
  userComment: string | null;
  currentPath: string | null;
  timestamp: string;
}

export interface AssistantFeedbackSummary {
  total: number;
  helpful: number;
  unhelpful: number;
  recent: StoredFeedbackItem[];
}

export class AssistantFeedbackStorageError extends Error {
  constructor() {
    super("Assistant feedback could not be saved or loaded.");
    this.name = "AssistantFeedbackStorageError";
  }
}

function boundedText(text: string | undefined, maxLength: number): string | null {
  const normalized = text?.trim().slice(0, maxLength);
  return normalized || null;
}

function storedFeedback(row: {
  id: string;
  source: string;
  rating: string;
  reasonCategory: string | null;
  userComment: string | null;
  currentPath: string | null;
  createdAt: Date;
}): StoredFeedbackItem {
  return {
    id: row.id,
    source: row.source as AssistantFeedbackSource,
    rating: row.rating as AssistantFeedbackRating,
    reasonCategory: row.reasonCategory,
    userComment: row.userComment,
    currentPath: row.currentPath,
    timestamp: row.createdAt.toISOString(),
  };
}

/** Persists both existing feedback contracts in one owner-aware, expiring store. */
export async function recordAssistantFeedback(
  payload: AssistantFeedbackPayload,
  now: Date = new Date(),
): Promise<{ success: true; id: string }> {
  const expiresAt = new Date(now.getTime() + ASSISTANT_FEEDBACK_RETENTION_MS);
  const data = {
    source: payload.source,
    feedbackKey: payload.feedbackKey,
    userId: payload.userId ?? null,
    rating: payload.rating,
    reasonCategory: payload.source === "user_guide" ? boundedText(payload.reasonCategory, 32) : null,
    userComment: payload.source === "user_guide"
      ? boundedText(payload.userComment, 1000)
      : boundedText(payload.comment, 1000),
    messageQuery: payload.source === "user_guide" ? boundedText(payload.messageQuery, 500) : null,
    currentPath: payload.source === "user_guide" ? boundedText(payload.currentPath, 200) : null,
    expiresAt,
  };

  try {
    const saved = await prisma.assistantFeedback.upsert({
      where: {
        source_feedbackKey: {
          source: payload.source,
          feedbackKey: payload.feedbackKey,
        },
      },
      create: data,
      update: payload.source === "skillos_assistant"
        ? {
            rating: payload.rating,
            userComment: data.userComment,
            expiresAt,
          }
        : {
            rating: payload.rating,
            reasonCategory: data.reasonCategory,
            userComment: data.userComment,
            messageQuery: data.messageQuery,
            currentPath: data.currentPath,
            expiresAt,
          },
      select: { id: true },
    });

    console.info("[assistant-feedback] persisted", {
      component: "assistant-feedback",
      check: "database-write",
      source: payload.source,
      rating: payload.rating,
    });
    return { success: true, id: saved.id };
  } catch (error) {
    console.error("[assistant-feedback] persistence failed", {
      component: "assistant-feedback",
      check: "database-write",
      source: payload.source,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw new AssistantFeedbackStorageError();
  }
}

/** Returns retention-window counts and a bounded recent sample for the owner dashboard. */
export async function getAssistantFeedbackSummary(
  limit: number = ASSISTANT_FEEDBACK_RECENT_LIMIT,
  now: Date = new Date(),
): Promise<AssistantFeedbackSummary> {
  const requestedLimit = Number.isFinite(limit) ? Math.floor(limit) : ASSISTANT_FEEDBACK_RECENT_LIMIT;
  const recentLimit = Math.min(ASSISTANT_FEEDBACK_RECENT_LIMIT, Math.max(1, requestedLimit));
  const where = { expiresAt: { gt: now } };

  try {
    const [total, ratingCounts, recentRows] = await Promise.all([
      prisma.assistantFeedback.count({ where }),
      prisma.assistantFeedback.groupBy({
        by: ["rating"],
        where,
        _count: { _all: true },
      }),
      prisma.assistantFeedback.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: recentLimit,
        select: {
          id: true,
          source: true,
          rating: true,
          reasonCategory: true,
          userComment: true,
          currentPath: true,
          createdAt: true,
        },
      }),
    ]);

    const countByRating = new Map(ratingCounts.map((row) => [row.rating, row._count._all]));
    return {
      total,
      helpful: (countByRating.get("helpful") ?? 0) + (countByRating.get("positive") ?? 0),
      unhelpful: (countByRating.get("unhelpful") ?? 0) + (countByRating.get("negative") ?? 0),
      recent: recentRows.map(storedFeedback),
    };
  } catch (error) {
    console.error("[assistant-feedback] read failed", {
      component: "assistant-feedback",
      check: "database-summary-read",
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw new AssistantFeedbackStorageError();
  }
}
