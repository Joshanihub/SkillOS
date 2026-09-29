import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createFounderMediaIntake,
  FOUNDER_KNOWLEDGE_VISIBILITIES,
  FounderKnowledgeConfigurationError,
  resolveFounderKnowledgeOwnerId,
  toFounderKnowledgeClientItem,
} from "@/lib/founder-knowledge";
import { createFounderKnowledgeUploadUrl } from "@/lib/founder-knowledge-storage";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_VOICE_NOTE_BYTES = 25 * 1024 * 1024;
const PHOTO_CONTENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const VOICE_NOTE_CONTENT_TYPES = new Set([
  "audio/mpeg", "audio/mp4", "audio/mp4a-latm", "audio/ogg", "audio/wav", "audio/webm", "video/mp4", "video/webm",
]);

const MediaUploadSchema = z.object({
  sourceType: z.enum(["photo", "voice_note"]),
  filename: z.string().trim().min(1).max(180),
  contentType: z.string().trim().min(1).max(120),
  byteLength: z.number().int().positive(),
  topics: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  linkedSkills: z.array(z.string().trim().min(1).max(128)).max(20).default([]),
  visibility: z.enum(FOUNDER_KNOWLEDGE_VISIBILITIES).default("personal"),
}).strict();

function mediaValidationError(sourceType: "photo" | "voice_note", contentType: string, byteLength: number): string | null {
  if (sourceType === "photo") {
    if (!PHOTO_CONTENT_TYPES.has(contentType)) return "Photos must be JPEG, PNG, WebP, or GIF files.";
    if (byteLength > MAX_PHOTO_BYTES) return "Photos must be 10 MB or smaller.";
    return null;
  }
  if (!VOICE_NOTE_CONTENT_TYPES.has(contentType)) {
    return "Voice notes must be MP3, MP4, M4A, OGG, WAV, or WebM files.";
  }
  if (byteLength > MAX_VOICE_NOTE_BYTES) return "Voice notes must be 25 MB or smaller.";
  return null;
}

/**
 * Creates an owner-bound intake record and a five-minute R2 PUT URL. The browser
 * uploads directly to private storage; SkillOS Labs Inc never relays the media payload.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const ownerId = await resolveFounderKnowledgeOwnerId(request);
  if (!ownerId) return NextResponse.json({ error: "Authentication required", code: "AUTH_REQUIRED" }, { status: 401 });

  const parsed = MediaUploadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid media upload request", code: "INVALID_BODY", details: parsed.error.flatten() }, { status: 400 });
  }
  const validationError = mediaValidationError(parsed.data.sourceType, parsed.data.contentType, parsed.data.byteLength);
  if (validationError) return NextResponse.json({ error: validationError, code: "INVALID_MEDIA" }, { status: 415 });

  try {
    const item = await createFounderMediaIntake({ ownerId, ...parsed.data });
    try {
      const upload = await createFounderKnowledgeUploadUrl({
        ownerId,
        itemId: item.id,
        filename: parsed.data.filename,
        contentType: parsed.data.contentType,
      });
      const updatedItem = await prisma.founderKnowledgeItem.update({
        where: { id: item.id },
        data: { mediaObjectKey: upload.objectKey },
      });
      return NextResponse.json({ item: toFounderKnowledgeClientItem(updatedItem), uploadUrl: upload.uploadUrl, expiresInSeconds: 300 }, { status: 201 });
    } catch (error) {
      await prisma.founderKnowledgeItem.update({
        where: { id: item.id },
        data: { ingestionStatus: "failed", ingestionError: "The private upload URL could not be created. No media was uploaded." },
      }).catch(() => null);
      throw error;
    }
  } catch (error) {
    if (error instanceof FounderKnowledgeConfigurationError) {
      return NextResponse.json({ error: error.message, code: "MEDIA_UPLOAD_UNAVAILABLE" }, { status: 503 });
    }
    console.error("[founder-knowledge] unable to create media upload", error);
    return NextResponse.json({ error: "The private media upload could not be prepared.", code: "MEDIA_UPLOAD_FAILED" }, { status: 503 });
  }
}
