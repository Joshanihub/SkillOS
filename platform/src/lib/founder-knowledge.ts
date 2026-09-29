import "server-only";

import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import type { FounderKnowledgeItem } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { inngest } from "@/lib/inngest/client";
import { assertFounderKnowledgeStorageConfigured, FounderKnowledgeStorageConfigurationError } from "@/lib/founder-knowledge-storage";
import { validateUrlSafety } from "@/lib/security/ssrf-guard";

export const FOUNDER_KNOWLEDGE_SOURCE_TYPES = ["url", "photo", "video", "voice_note", "text"] as const;
export const FOUNDER_KNOWLEDGE_VISIBILITIES = ["personal", "skill-enrichment", "public"] as const;

export type FounderKnowledgeSourceType = (typeof FOUNDER_KNOWLEDGE_SOURCE_TYPES)[number];
export type FounderKnowledgeVisibility = (typeof FOUNDER_KNOWLEDGE_VISIBILITIES)[number];

export interface CreateFounderKnowledgeInput {
  ownerId: string;
  sourceType: FounderKnowledgeSourceType;
  sourceUrl?: string;
  rawContent?: string;
  topics: string[];
  linkedSkills: string[];
  visibility: FounderKnowledgeVisibility;
}

export interface CreateFounderMediaIntakeInput {
  ownerId: string;
  sourceType: "photo" | "voice_note";
  filename: string;
  contentType: string;
  byteLength: number;
  topics: string[];
  linkedSkills: string[];
  visibility: FounderKnowledgeVisibility;
}

export class FounderKnowledgeConfigurationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "FounderKnowledgeConfigurationError";
  }
}

/** Removes private storage addressing from all browser-facing API receipts. */
export function toFounderKnowledgeClientItem(item: FounderKnowledgeItem): Omit<FounderKnowledgeItem, "mediaObjectKey"> {
  const { mediaObjectKey: _mediaObjectKey, ...clientItem } = item;
  return clientItem;
}

function normalizeValues(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export async function resolveFounderKnowledgeOwnerId(request: NextRequest): Promise<string | null> {
  const session = await auth();
  if (session?.user?.id) return session.user.id;

  const authorizationHeader = request.headers.get("authorization") ?? "";
  const rawApiKey = authorizationHeader.replace(/^Bearer\s+/i, "").trim();
  if (!rawApiKey) return null;

  const keyHash = createHash("sha256").update(rawApiKey).digest("hex");
  const apiKey = await prisma.apiKey.findUnique({
    where: { keyHash },
    select: { userId: true, revokedAt: true, expiresAt: true, scope: true },
  });
  if (!apiKey || apiKey.revokedAt || (apiKey.expiresAt && apiKey.expiresAt < new Date()) || apiKey.scope === "read_only") {
    return null;
  }
  return apiKey.userId;
}

function assertMediaProviderConfigured(sourceType: "photo" | "voice_note"): void {
  assertFounderKnowledgeStorageConfigured();
  if (!process.env.OPENAI_API_KEY) {
    const providerName = sourceType === "photo" ? "a vision-capable OpenAI Responses model" : "OpenAI transcription";
    throw new FounderKnowledgeConfigurationError(
      `${sourceType === "photo" ? "Photo" : "Voice-note"} sharing requires ${providerName}. Set OPENAI_API_KEY; no item was created.`,
    );
  }
}

/**
 * Creates a private upload receipt before a browser receives an R2 presigned URL.
 * The caller must store the generated object key before the browser can complete it.
 *
 * Failure modes:
 * - Rejects absent R2/OpenAI configuration before creating a database item.
 * - Rejects malformed media metadata before an upload URL can be generated.
 */
export async function createFounderMediaIntake(input: CreateFounderMediaIntakeInput) {
  try {
    assertMediaProviderConfigured(input.sourceType);
  } catch (error) {
    if (error instanceof FounderKnowledgeStorageConfigurationError) {
      throw new FounderKnowledgeConfigurationError(error.message);
    }
    throw error;
  }
  const topics = normalizeValues(input.topics);
  const linkedSkills = normalizeValues(input.linkedSkills);
  return prisma.founderKnowledgeItem.create({
    data: {
      ownerId: input.ownerId,
      sourceType: input.sourceType,
      rawContent: `${input.sourceType === "photo" ? "Photo" : "Voice note"}: ${input.filename}`,
      mediaContentType: input.contentType,
      mediaBytes: input.byteLength,
      topics: JSON.stringify(topics),
      linkedSkills: JSON.stringify(linkedSkills),
      visibility: input.visibility,
      ingestionStatus: "pending_upload",
    },
  });
}

/**
 * Creates an owner-bound knowledge item and dispatches an extraction job.
 *
 * Failure modes:
 * - URL/video ingestion rejects before persistence when the extraction provider is absent.
 * - Dispatch failures persist a failed receipt so the owner can see that nothing was ingested.
 */
export async function createFounderKnowledgeItem(input: CreateFounderKnowledgeInput) {
  const sourceUrl = input.sourceUrl?.trim() || null;
  const rawContent = input.rawContent?.trim() || "";
  const topics = normalizeValues(input.topics);
  const linkedSkills = normalizeValues(input.linkedSkills);

  if ((input.sourceType === "url" || input.sourceType === "video") && !sourceUrl) {
    throw new FounderKnowledgeConfigurationError("A public source URL is required for this item type.");
  }
  if (sourceUrl) {
    const safety = validateUrlSafety(sourceUrl);
    if (!safety.safe) {
      throw new FounderKnowledgeConfigurationError(safety.reason ?? "The source URL violates the SSRF safety policy.");
    }
  }
  if (input.sourceType === "text" && !rawContent) {
    throw new FounderKnowledgeConfigurationError("Text shares require non-empty content.");
  }
  if (input.sourceType === "photo" || input.sourceType === "voice_note") {
    throw new FounderKnowledgeConfigurationError("Use the private media upload endpoint for photos and voice notes.");
  }
  if ((input.sourceType === "url" || input.sourceType === "video") && !process.env.TAVILY_API_KEY) {
    throw new FounderKnowledgeConfigurationError("URL and video sharing require TAVILY_API_KEY for extraction. No item was created.");
  }

  const item = await prisma.founderKnowledgeItem.create({
    data: {
      ownerId: input.ownerId,
      sourceUrl,
      sourceType: input.sourceType,
      rawContent,
      topics: JSON.stringify(topics),
      linkedSkills: JSON.stringify(linkedSkills),
      visibility: input.visibility,
      ingestionStatus: "pending",
    },
  });

  try {
    await inngest.send({
      name: "knowledge/document.ingested",
      data: {
        url: sourceUrl ?? undefined,
        text: input.sourceType === "text" ? rawContent : undefined,
        title: sourceUrl ?? "Founder knowledge share",
        sourceId: `founder-knowledge:${input.ownerId}`,
        metadata: {
          founderKnowledgeItemId: item.id,
          ownerId: input.ownerId,
          visibility: input.visibility,
          topics,
          linkedSkills,
        },
      },
    });
  } catch (error) {
    await prisma.founderKnowledgeItem.update({
      where: { id: item.id },
      data: {
        ingestionStatus: "failed",
        ingestionError: "The extraction job could not be dispatched. No knowledge was ingested.",
      },
    });
    throw error;
  }

  return item;
}
