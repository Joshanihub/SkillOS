/**
 * POST /api/studio/transcribe
 *
 * Transcribes one user-selected audio or video clip for the current Studio
 * session. The media is forwarded to the configured provider and deliberately
 * is not written to the SkillOS Labs Inc database or filesystem. The client presents
 * the resulting text for review before it becomes part of a skill transcript.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export const runtime = "nodejs";

const MAX_MEDIA_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(["flac", "mp3", "mp4", "mpeg", "mpga", "m4a", "ogg", "wav", "webm"]);

function hasSupportedMediaExtension(fileName: string): boolean {
  const extension = fileName.split(".").pop()?.toLowerCase();
  return Boolean(extension && ALLOWED_EXTENSIONS.has(extension));
}

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Authentication required", "UNAUTHORIZED");
  }
  if (!process.env.OPENAI_API_KEY) {
    return errorResponse(
      503,
      "Media transcription requires a configured OpenAI provider.",
      "PROVIDER_NOT_CONFIGURED"
    );
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_MEDIA_BYTES + 128 * 1024) {
    return errorResponse(413, "Media files must be 10 MB or smaller.", "FILE_TOO_LARGE");
  }

  let uploadedFile: File;
  try {
    const formData = await request.formData();
    const candidate = formData.get("file");
    if (!(candidate instanceof File)) {
      return errorResponse(400, "A media file is required.", "FILE_REQUIRED");
    }
    uploadedFile = candidate;
  } catch {
    return errorResponse(400, "Invalid upload body.", "INVALID_BODY");
  }

  const isMedia = uploadedFile.type.startsWith("audio/") || uploadedFile.type.startsWith("video/");
  if (!isMedia || !hasSupportedMediaExtension(uploadedFile.name)) {
    return errorResponse(415, "Use a supported audio or video format.", "UNSUPPORTED_MEDIA_TYPE");
  }
  if (uploadedFile.size === 0) {
    return errorResponse(400, "The media file is empty.", "EMPTY_FILE");
  }
  if (uploadedFile.size > MAX_MEDIA_BYTES) {
    return errorResponse(413, "Media files must be 10 MB or smaller.", "FILE_TOO_LARGE");
  }

  const providerFormData = new FormData();
  providerFormData.set("model", "gpt-4o-mini-transcribe");
  providerFormData.set("file", uploadedFile, uploadedFile.name);

  try {
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: providerFormData,
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      console.error(`[studio] Transcription provider returned ${response.status}.`);
      return errorResponse(
        502,
        "Transcription provider is unavailable. No media was stored.",
        "PROVIDER_ERROR"
      );
    }

    const payload = (await response.json()) as { text?: unknown };
    const text = typeof payload.text === "string" ? payload.text.trim() : "";
    if (!text) {
      return errorResponse(
        422,
        "No speech could be transcribed from that clip.",
        "NO_SPEECH_DETECTED"
      );
    }
    return NextResponse.json({ text });
  } catch {
    console.error("[studio] Transcription request failed.");
    return errorResponse(
      502,
      "Transcription provider is unavailable. No media was stored.",
      "PROVIDER_ERROR"
    );
  }
}
