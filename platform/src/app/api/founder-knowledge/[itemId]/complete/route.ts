import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveFounderKnowledgeOwnerId, toFounderKnowledgeClientItem } from "@/lib/founder-knowledge";
import { getFounderKnowledgeMediaMetadata } from "@/lib/founder-knowledge-storage";
import { inngest } from "@/lib/inngest/client";

export const runtime = "nodejs";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_VOICE_NOTE_BYTES = 25 * 1024 * 1024;

/**
 * Verifies that the object actually reached R2 before queueing extraction.
 * It is idempotent after a successful queue: repeat calls return the same receipt.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ itemId: string }> },
): Promise<NextResponse> {
  const ownerId = await resolveFounderKnowledgeOwnerId(request);
  if (!ownerId) return NextResponse.json({ error: "Authentication required", code: "AUTH_REQUIRED" }, { status: 401 });
  const { itemId } = await context.params;
  const item = await prisma.founderKnowledgeItem.findFirst({ where: { id: itemId, ownerId } });
  if (!item) return NextResponse.json({ error: "Knowledge item not found", code: "NOT_FOUND" }, { status: 404 });
  if (item.sourceType !== "photo" && item.sourceType !== "voice_note") {
    return NextResponse.json({ error: "This item is not a media upload", code: "INVALID_MEDIA_ITEM" }, { status: 409 });
  }
  if (item.ingestionStatus !== "pending_upload") {
    return NextResponse.json({ item: toFounderKnowledgeClientItem(item), status: item.ingestionStatus }, { status: 200 });
  }
  if (!item.mediaObjectKey || !item.mediaContentType || !item.mediaBytes) {
    return NextResponse.json({ error: "The upload receipt is incomplete", code: "INVALID_MEDIA_ITEM" }, { status: 409 });
  }

  try {
    const uploadedMedia = await getFounderKnowledgeMediaMetadata(item.mediaObjectKey);
    const byteLimit = item.sourceType === "photo" ? MAX_PHOTO_BYTES : MAX_VOICE_NOTE_BYTES;
    if (uploadedMedia.contentType !== item.mediaContentType || uploadedMedia.contentLength !== item.mediaBytes || uploadedMedia.contentLength > byteLimit) {
      await prisma.founderKnowledgeItem.update({
        where: { id: item.id },
        data: { ingestionStatus: "failed", ingestionError: "The uploaded file did not match its signed upload receipt. No extraction was performed." },
      });
      return NextResponse.json({ error: "Uploaded media verification failed", code: "UPLOAD_VERIFICATION_FAILED" }, { status: 422 });
    }

    const queuedItem = await prisma.founderKnowledgeItem.update({
      where: { id: item.id },
      data: { ingestionStatus: "pending", ingestionError: null },
    });
    await inngest.send({ name: "founder-knowledge/media.ingest", data: { founderKnowledgeItemId: item.id } });
    return NextResponse.json({ item: toFounderKnowledgeClientItem(queuedItem), status: "queued" }, { status: 202 });
  } catch (error) {
    console.error("[founder-knowledge] unable to verify private upload", error);
    return NextResponse.json({ error: "The private upload could not be verified. It was not sent for extraction.", code: "UPLOAD_VERIFICATION_UNAVAILABLE" }, { status: 503 });
  }
}
