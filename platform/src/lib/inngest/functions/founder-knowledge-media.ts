import { inngest } from "../client";
import { prisma } from "@/lib/prisma";
import { readFounderKnowledgeMedia } from "@/lib/founder-knowledge-storage";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_VOICE_NOTE_BYTES = 25 * 1024 * 1024;
const PHOTO_PROMPT = [
  "Extract factual, decision-useful information visible in this founder-provided image.",
  "Describe text, diagrams, tables, and salient objects. Preserve uncertainty: do not infer facts not supported by the image.",
  "Return plain text with concise sections: Summary, Visible evidence, and Open questions.",
].join(" ");

interface FounderKnowledgeMediaEventData {
  founderKnowledgeItemId: string;
}

function extractResponsesText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const response = payload as { output_text?: unknown; output?: unknown };
  if (typeof response.output_text === "string") return response.output_text.trim();
  if (!Array.isArray(response.output)) return "";
  return response.output.flatMap((outputItem) => {
    if (!outputItem || typeof outputItem !== "object") return [];
    const content = (outputItem as { content?: unknown }).content;
    if (!Array.isArray(content)) return [];
    return content.flatMap((contentItem) => {
      if (!contentItem || typeof contentItem !== "object") return [];
      const text = (contentItem as { text?: unknown }).text;
      return typeof text === "string" ? [text] : [];
    });
  }).join("\n").trim();
}

async function extractPhotoKnowledge(bytes: Uint8Array, contentType: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OpenAI vision provider is not configured.");
  const dataUrl = `data:${contentType};base64,${Buffer.from(bytes).toString("base64")}`;
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: process.env.OPENAI_VISION_MODEL?.trim() || "gpt-4.1-mini",
      input: [{
        role: "user",
        content: [
          { type: "input_text", text: PHOTO_PROMPT },
          { type: "input_image", image_url: dataUrl, detail: "high" },
        ],
      }],
      max_output_tokens: 1_500,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`OpenAI vision extraction returned HTTP ${response.status}.`);
  const extractedText = extractResponsesText(await response.json());
  if (!extractedText) throw new Error("OpenAI vision extraction returned no readable content.");
  return extractedText.slice(0, 20_000);
}

async function transcribeVoiceNote(bytes: Uint8Array, contentType: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OpenAI transcription provider is not configured.");
  const fileExtension = contentType.includes("webm") ? "webm" : contentType.includes("ogg") ? "ogg" : contentType.includes("wav") ? "wav" : contentType.includes("mp4") ? "mp4" : "mp3";
  // AWS exposes Uint8Array<ArrayBufferLike>; File requires a concrete ArrayBuffer.
  const transcriptionBytes = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(transcriptionBytes).set(bytes);
  const transcriptionRequest = new FormData();
  transcriptionRequest.set("model", "gpt-transcribe");
  transcriptionRequest.set("file", new File([transcriptionBytes], `voice-note.${fileExtension}`, { type: contentType }));
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: transcriptionRequest,
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) throw new Error(`OpenAI transcription returned HTTP ${response.status}.`);
  const payload = await response.json() as { text?: unknown };
  const transcript = typeof payload.text === "string" ? payload.text.trim() : "";
  if (!transcript) throw new Error("OpenAI transcription returned no speech.");
  return transcript.slice(0, 50_000);
}

/**
 * Extracts owner-private media in the background. It never writes content into
 * KnowledgeDocument; review is required before a founder item can leave its feed.
 */
export const founderKnowledgeMediaIngest = inngest.createFunction(
  {
    id: "founder-knowledge-media-ingest",
    name: "Extract Founder Knowledge Media",
    retries: 3,
    concurrency: { limit: 3 },
    triggers: [{ event: "founder-knowledge/media.ingest" }],
  },
  async ({ event, step }) => {
    const data = event.data as FounderKnowledgeMediaEventData;
    const founderItem = await step.run("mark-media-processing", async () => {
      const item = await prisma.founderKnowledgeItem.findUnique({ where: { id: data.founderKnowledgeItemId } });
      if (!item || (item.sourceType !== "photo" && item.sourceType !== "voice_note") || !item.mediaObjectKey || !item.mediaContentType || !item.mediaBytes) {
        throw new Error("The founder media intake record is incomplete.");
      }
      return prisma.founderKnowledgeItem.update({
        where: { id: item.id },
        data: { ingestionStatus: "processing", ingestionError: null },
      });
    });

    try {
      const extractedContent = await step.run("extract-private-media", async () => {
        const media = await readFounderKnowledgeMedia(founderItem.mediaObjectKey!);
        const byteLimit = founderItem.sourceType === "photo" ? MAX_PHOTO_BYTES : MAX_VOICE_NOTE_BYTES;
        if (media.contentType !== founderItem.mediaContentType || media.bytes.byteLength !== founderItem.mediaBytes || media.bytes.byteLength > byteLimit) {
          throw new Error("The private media object no longer matches its verified upload receipt.");
        }
        return founderItem.sourceType === "photo"
          ? extractPhotoKnowledge(media.bytes, media.contentType)
          : transcribeVoiceNote(media.bytes, media.contentType);
      });

      await step.run("save-private-extraction", async () => {
        await prisma.founderKnowledgeItem.update({
          where: { id: founderItem.id },
          data: { extractedContent, ingestionStatus: "ready", ingestionError: null },
        });
      });
      return { status: "ready", founderKnowledgeItemId: founderItem.id, sourceType: founderItem.sourceType };
    } catch (error) {
      await prisma.founderKnowledgeItem.update({
        where: { id: founderItem.id },
        data: { ingestionStatus: "failed", ingestionError: "Media extraction failed. The private file remains stored but no knowledge was added." },
      }).catch(() => null);
      throw error;
    }
  },
);
