/**
 * POST /api/knowledge/ingest
 *
 * BQ-06: Live Knowledge Ingestion API
 *
 * Accepts a URL to scrape or raw text to store, dispatches a durable Inngest
 * background job to extract + persist the content into the KnowledgeDocument store.
 *
 * Auth: API key (Bearer token in Authorization header) OR active admin/user session.
 *       Anonymous access is rejected.
 *
 * Request body (JSON):
 * {
 *   url?:           string  — URL to scrape and ingest
 *   text?:          string  — Raw text to ingest directly (no scraping)
 *   title?:         string  — Document title (required when using text)
 *   sourceId?:      string  — Source label, default "user-upload"
 *   authorityScore?: number — 0–100 authority override (auto-derived from domain if omitted)
 *   expiresAt?:     string  — ISO datetime; null or omit = keep indefinitely
 *   ttlDays?:       number  — Convenience: sets expiresAt = now + ttlDays
 *   metadata?:      object  — Arbitrary metadata to attach to the document
 * }
 *
 * Response 202 (accepted — background job dispatched):
 * {
 *   status: "queued",
 *   jobId: string,
 *   message: string
 * }
 *
 * Failure modes:
 *   400 — missing url AND text; or text provided without title
 *   401 — no valid session or API key
 *   429 — rate limit (Inngest concurrency enforced at function level)
 *   503 — Inngest unavailable (dispatch failed)
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { inngest } from "@/lib/inngest/client";
import { authorizeKnowledgeAdministrator } from "@/lib/knowledge-api-auth";
import type { KnowledgeIngestEventData } from "@/lib/inngest/functions/knowledge-ingest";
import { z } from "zod";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

const ingestSchema = z.object({
  url: z.string().url().optional(),
  text: z.string().min(1).max(50_000).optional(),
  title: z.string().min(1).max(500).optional(),
  sourceId: z.string().min(1).max(100).default("user-upload"),
  authorityScore: z.number().int().min(0).max(100).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  ttlDays: z.number().int().min(1).max(3650).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
}).refine(
  (d) => d.url || d.text,
  { message: "Provide either url (to scrape) or text (raw content)." }
).refine(
  (d) => !(d.text && !d.title),
  { message: "title is required when ingesting raw text." }
);

export async function POST(request: NextRequest): Promise<NextResponse> {
  const authorization = await authorizeKnowledgeAdministrator(request, "write");
  if (!authorization.ok) return errorResponse(authorization.status, authorization.error, authorization.code);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "Request body must be valid JSON.", "INVALID_JSON");
  }

  const parsed = ingestSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => i.message).join(" ");
    return errorResponse(400, message, "INVALID_BODY");
  }

  const data = parsed.data;
  if (data.url) {
    const { validateUrlSafety } = await import("@/lib/security/ssrf-guard");
    const safety = validateUrlSafety(data.url);
    if (!safety.safe) {
      return errorResponse(400, safety.reason ?? "URL violates SSRF safety policy.", "SSRF_PROHIBITED");
    }
  }

  if (data.url && !process.env.TAVILY_API_KEY) {
    return errorResponse(503, "URL ingestion requires TAVILY_API_KEY. No document was queued.", "KNOWLEDGE_EXTRACTION_UNAVAILABLE");
  }

  // Resolve final expiresAt: explicit datetime > ttlDays > null (permanent)
  let expiresAt: string | null = null;
  if (data.expiresAt !== undefined && data.expiresAt !== null) {
    expiresAt = data.expiresAt;
  } else if (data.ttlDays) {
    const exp = new Date();
    exp.setDate(exp.getDate() + data.ttlDays);
    expiresAt = exp.toISOString();
  }

  const eventData: KnowledgeIngestEventData = {
    url: data.url,
    text: data.text,
    title: data.title,
    sourceId: data.sourceId,
    authorityScore: data.authorityScore,
    expiresAt,
    metadata: {
      ...(data.metadata ?? {}),
      ingestedByUserId: authorization.userId,
      requestedAt: new Date().toISOString(),
    },
  };

  try {
    const sent = await inngest.send({
      name: "knowledge/document.ingested",
      data: eventData,
    });

    const jobId = Array.isArray((sent as { ids?: string[] }).ids)
      ? ((sent as { ids?: string[] }).ids?.[0] ?? null)
      : null;

    return NextResponse.json(
      {
        status: "queued",
        jobId,
        message: data.url
          ? `URL "${data.url}" queued for scraping and ingestion.`
          : `Document "${data.title}" queued for ingestion.`,
      },
      { status: 202 }
    );
  } catch (err) {
    console.error("[knowledge/ingest] Inngest dispatch failed:", err instanceof Error ? err.message : err);
    return errorResponse(503, "Knowledge ingestion service is temporarily unavailable.", "INGEST_DISPATCH_FAILED");
  }
}
