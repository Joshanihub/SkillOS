/**
 * POST /api/studio/transcribe
 *
 * Transcribes one user-selected audio or video clip for the current Studio
 * session. The media is forwarded to the configured provider and deliberately
 * is not written to the SkillOS database or filesystem. The client presents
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

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({ error: "Media transcription requires a configured OpenAI provider." }, { status: 503 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_MEDIA_BYTES + 128 * 1024) {
    return NextResponse.json({ error: "Media files must be 10 MB or smaller." }, { status: 413 });
  }

  let uploadedFile: File;
  try {
    const formData = await request.formData();
    const candidate = formData.get("file");
    if (!(candidate instanceof File)) {
      return NextResponse.json({ error: "A media file is required." }, { status: 400 });
    }
    uploadedFile = candidate;
  } catch {
    return NextResponse.json({ error: "Invalid upload body." }, { status: 400 });
  }

  const isMedia = uploadedFile.type.startsWith("audio/") || uploadedFile.type.startsWith("video/");
  if (!isMedia || !hasSupportedMediaExtension(uploadedFile.name)) {
    return NextResponse.json({ error: "Use a supported audio or video format." }, { status: 415 });
  }
  if (uploadedFile.size === 0) {
    return NextResponse.json({ error: "The media file is empty." }, { status: 400 });
  }
  if (uploadedFile.size > MAX_MEDIA_BYTES) {
    return NextResponse.json({ error: "Media files must be 10 MB or smaller." }, { status: 413 });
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
      return NextResponse.json({ error: "Transcription provider is unavailable. No media was stored." }, { status: 502 });
    }

    const payload = await response.json() as { text?: unknown };
    const text = typeof payload.text === "string" ? payload.text.trim() : "";
    if (!text) {
      return NextResponse.json({ error: "No speech could be transcribed from that clip." }, { status: 422 });
    }
    return NextResponse.json({ text });
  } catch {
    console.error("[studio] Transcription request failed.");
    return NextResponse.json({ error: "Transcription provider is unavailable. No media was stored." }, { status: 502 });
  }
}
